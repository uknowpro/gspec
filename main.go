package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"embed"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
)

//go:embed web/index.html web/styles.css web/*.mjs runtime/*.mjs sprite-samples/*.sprite.json sprite-samples/*.png examples/*.gspec examples/media/*.wav
var frontend embed.FS

//go:embed VERSION
var releaseVersion string

var rendererRevision = sync.OnceValue(func() string {
	digest := sha256.New()
	for _, dir := range []string{"runtime", "web"} {
		_ = fs.WalkDir(frontend, dir, func(name string, entry fs.DirEntry, err error) error {
			if err != nil || entry.IsDir() {
				return err
			}
			data, err := frontend.ReadFile(name)
			if err == nil {
				fmt.Fprintf(digest, "%s %d\n", name, len(data))
				digest.Write(data)
			}
			return err
		})
	}
	return fmt.Sprintf("%x", digest.Sum(nil))
})

func main() {
	if err := run(os.Args[1:], os.Stdout, os.Stderr); err != nil {
		fmt.Fprintln(os.Stderr, "gspec:", err)
		os.Exit(1)
	}
}

func run(args []string, output, diagnostics io.Writer) error {
	if len(args) == 0 {
		args = []string{"serve"}
	}
	if len(args) == 1 && (args[0] == "--version" || args[0] == "version") {
		fmt.Fprintln(output, "GSpec "+strings.TrimSpace(releaseVersion))
		return nil
	}
	if args[0] == "export" {
		return runBatch(args[1:], output, diagnostics)
	}
	if args[0] == "fmt" || args[0] == "lint" || args[0] == "inspect" || args[0] == "migrate" {
		return runSourceCommand(args[0], args[1:], output, diagnostics)
	}
	if args[0] == "verify" {
		if len(args) != 2 {
			return errors.New("usage: gspec verify archive.zip")
		}
		return verifyArchive(args[1], output)
	}
	if args[0] == "web" {
		return runWeb(args[1:], output, diagnostics)
	}
	if args[0] == "builds" {
		return runBuilds(args[1:], output, diagnostics)
	}
	if args[0] == "unity" {
		return runUnityInspect(args[1:], output)
	}
	if args[0] == "library" {
		return runLibrary(args[1:], output, diagnostics)
	}
	if args[0] != "serve" {
		return fmt.Errorf("unknown command %q; use serve, export, fmt, lint, inspect, migrate, verify, web, builds, unity, or library", args[0])
	}

	flags := flag.NewFlagSet("gspec serve", flag.ContinueOnError)
	flags.SetOutput(diagnostics)
	port := flags.Int("port", 4173, "local port, or 0 for an available port")
	noOpen := flags.Bool("no-open", false, "leave opening the editor to the caller")
	projectPath := flags.String("project", "", "game project folder")
	spriteGen := flags.String("sprite-gen", os.Getenv("GSPEC_SPRITE_GEN"), "path to an optional sprite-gen executable")
	watchStdin := flags.Bool("watch-stdin", false, "stop when the launching process closes stdin")
	if err := flags.Parse(args[1:]); err != nil {
		if errors.Is(err, flag.ErrHelp) {
			return nil
		}
		return err
	}
	if flags.NArg() != 0 || *port < 0 || *port > 65535 {
		return errors.New("expected a port from 0 to 65535 and no positional arguments")
	}

	handler := editorHandler()
	if *projectPath != "" {
		project, err := openProject(*projectPath)
		if err != nil {
			return fmt.Errorf("open project: %w", err)
		}
		defer project.root.Close()
		if *spriteGen != "" {
			if err := checkSpriteTool(*spriteGen); err != nil {
				return err
			}
			project.spriteGen = *spriteGen
		}
		handler = project.handler(handler)
	}

	listener, err := net.Listen("tcp4", net.JoinHostPort("127.0.0.1", strconv.Itoa(*port)))
	if err != nil {
		return fmt.Errorf("start the local server: %w", err)
	}
	defer listener.Close()

	server := &http.Server{
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
		IdleTimeout:       30 * time.Second,
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if *watchStdin {
		go func() {
			io.Copy(io.Discard, os.Stdin)
			stop()
		}()
	}

	done := make(chan error, 1)
	go func() { done <- server.Serve(listener) }()

	url := "http://" + listener.Addr().String()
	if err := json.NewEncoder(output).Encode(struct {
		URL string `json:"url"`
	}{URL: url}); err != nil {
		server.Close()
		return err
	}
	if !*noOpen {
		if err := openBrowser(url); err != nil {
			fmt.Fprintf(diagnostics, "Open %s in your browser (%v).\n", url, err)
		}
	}

	select {
	case err := <-done:
		if !errors.Is(err, http.ErrServerClosed) {
			return err
		}
	case <-ctx.Done():
		shutdown, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		return server.Shutdown(shutdown)
	}
	return nil
}

func editorHandler() http.Handler {
	vorbis := vorbisHandler()
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api/unity-package" {
			serveUnityPackage(w, r)
			return
		}
		if r.URL.Path == "/api/audio/vorbis" {
			vorbis.ServeHTTP(w, r)
			return
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}

		name := strings.TrimPrefix(r.URL.Path, "/")
		if name == "api/renderer" {
			w.Header().Set("Content-Type", "text/plain; charset=utf-8")
			w.Header().Set("Cache-Control", "no-store")
			w.Header().Set("X-GSpec-Version", strings.TrimSpace(releaseVersion))
			fmt.Fprint(w, rendererRevision())
			return
		}
		legacyModule := strings.HasSuffix(name, ".mjs") && !strings.Contains(name, "/")
		switch {
		case name == "" || name == "index.html":
			name = "web/index.html"
		case name == "styles.css":
			name = "web/styles.css"
		case strings.HasSuffix(name, ".gspec") && !strings.Contains(name, "/"):
			// Preserve the original public URLs for built-in examples.
			name = "examples/" + name
		case legacyModule:
			name = "runtime/" + name
		}
		contents, err := frontend.ReadFile(name)
		if err != nil && legacyModule {
			// The original URLs also exposed the editor's modules.
			name = "web/" + strings.TrimPrefix(name, "runtime/")
			contents, err = frontend.ReadFile(name)
		}
		if err != nil {
			http.NotFound(w, r)
			return
		}

		switch {
		case strings.HasSuffix(name, ".mjs"):
			w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
		case strings.HasSuffix(name, ".gspec"):
			w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		}
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		http.ServeContent(w, r, name, time.Time{}, bytes.NewReader(contents))
	})
}

func openBrowser(url string) error {
	var command *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		command = exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", url)
	case "darwin":
		command = exec.Command("open", url)
	default:
		command = exec.Command("xdg-open", url)
	}
	if err := command.Start(); err != nil {
		return err
	}
	go command.Wait()
	return nil
}
