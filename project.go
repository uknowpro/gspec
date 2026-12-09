package main

import (
	"archive/zip"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"
	"sync"
)

const maxSourceSize = 1 << 20
const maxOutputSize = 128 << 20

type project struct {
	root      *os.Root
	name      string
	workspace string
	output    string
	mu        sync.Mutex
	spriteGen string
	toolMu    sync.Mutex
}

func openProject(directory string) (*project, error) {
	absolute, err := filepath.Abs(directory)
	if err != nil {
		return nil, err
	}
	root, err := os.OpenRoot(absolute)
	if err != nil {
		return nil, err
	}
	id := sha256.Sum256([]byte(absolute))
	p := &project{root: root, name: filepath.Base(absolute), workspace: hex.EncodeToString(id[:]), output: "gspec-output"}

	data, err := root.ReadFile("gspec.json")
	if errors.Is(err, fs.ErrNotExist) {
		return p, nil
	}
	var config struct {
		Output string `json:"output"`
	}
	if err == nil {
		err = json.Unmarshal(data, &config)
	}
	if err == nil && config.Output != "" {
		if _, err = projectPath(config.Output); err == nil {
			p.output = config.Output
		}
	}
	if err != nil {
		root.Close()
		return nil, fmt.Errorf("gspec.json: %w", err)
	}
	return p, nil
}

func projectPath(name string) (string, error) {
	if name == "." || !fs.ValidPath(name) || strings.ContainsAny(name, "\\:") {
		return "", errors.New("a project-relative path is required")
	}
	return filepath.Localize(name)
}

func revision(data []byte) string {
	hash := sha256.Sum256(data)
	return `"` + hex.EncodeToString(hash[:]) + `"`
}

func (p *project) handler(fallback http.Handler) http.Handler {
	router := http.NewServeMux()
	router.Handle("/", fallback)
	router.HandleFunc("GET /api/project", p.list)
	router.HandleFunc("GET /api/project/file", p.read)
	router.HandleFunc("GET /api/project/audio", p.readAudio)
	router.HandleFunc("GET /api/project/image", p.readImage)
	router.HandleFunc("GET /api/project/unity", p.inspectUnity)
	router.HandleFunc("GET /api/project/sprite", p.sprite)
	router.HandleFunc("PUT /api/project/sprite", p.sprite)
	router.HandleFunc("GET /api/project/tools/sprite-gen", p.spriteTool)
	router.HandleFunc("POST /api/project/tools/sprite-gen", p.spriteTool)
	router.HandleFunc("PUT /api/project/file", p.save)
	router.HandleFunc("PUT /api/project/source-edits", p.saveSourceEdits)
	router.HandleFunc("PUT /api/project/output", p.writeOutput)
	router.HandleFunc("HEAD /api/project/output", p.readOutputFingerprint)
	router.HandleFunc("GET /api/project/export-history", p.exportHistory)
	router.HandleFunc("GET /api/project/frame-checkpoint", p.frameCheckpoint)
	router.HandleFunc("PUT /api/project/frame-checkpoint", p.frameCheckpoint)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/api/") {
			host, _, err := net.SplitHostPort(r.Host)
			if err != nil || host != "127.0.0.1" {
				http.Error(w, "Expected the local editor address", http.StatusForbidden)
				return
			}
			if origin := r.Header.Get("Origin"); origin != "" && origin != "http://"+r.Host {
				http.Error(w, "Expected a request from the local editor", http.StatusForbidden)
				return
			}
			w.Header().Set("Cache-Control", "no-store")
			w.Header().Set("X-Content-Type-Options", "nosniff")
		}
		if r.Method == http.MethodGet {
			switch r.URL.Path {
			case "/api/project/file", "/api/project/audio", "/api/project/image", "/api/project/sprite":
				name := r.URL.Query().Get("path")
				if _, err := projectPath(name); err == nil {
					if err := checkPathSpelling(p.root.FS(), name); err != nil {
						http.Error(w, err.Error(), http.StatusConflict)
						return
					}
				}
			}
		}
		router.ServeHTTP(w, r)
	})
}

func (p *project) list(w http.ResponseWriter, _ *http.Request) {
	files := []string{}
	err := fs.WalkDir(p.root.FS(), ".", func(name string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if entry.IsDir() {
			lower := path.Base(name)
			if name != "." && (strings.HasPrefix(lower, ".") || name == p.output || lower == "node_modules") {
				return fs.SkipDir
			}
		} else if entry.Type().IsRegular() && strings.EqualFold(path.Ext(name), ".gspec") {
			files = append(files, name)
		}
		return nil
	})
	if err != nil {
		http.Error(w, "Could not list project files", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(struct {
		Name      string   `json:"name"`
		Workspace string   `json:"workspace"`
		Output    string   `json:"output"`
		Files     []string `json:"files"`
	}{p.name, p.workspace, p.output, files})
}

func sourcePath(w http.ResponseWriter, r *http.Request) (string, bool) {
	name, err := projectPath(r.URL.Query().Get("path"))
	if err != nil || !strings.EqualFold(filepath.Ext(name), ".gspec") {
		http.Error(w, "Expected a project-relative .gspec path", http.StatusBadRequest)
		return "", false
	}
	return name, true
}

func (p *project) read(w http.ResponseWriter, r *http.Request) {
	name, ok := sourcePath(w, r)
	if !ok {
		return
	}
	p.mu.Lock()
	data, err := p.root.ReadFile(name)
	p.mu.Unlock()
	if err != nil {
		if errors.Is(err, fs.ErrNotExist) {
			http.NotFound(w, r)
		} else {
			http.Error(w, "Could not read the project file", http.StatusForbidden)
		}
		return
	}
	w.Header().Set("ETag", revision(data))
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.Write(data)
}

func (p *project) readAudio(w http.ResponseWriter, r *http.Request) {
	name, err := projectPath(r.URL.Query().Get("path"))
	if err != nil || !strings.EqualFold(filepath.Ext(name), ".wav") {
		http.Error(w, "Expected a project-relative WAV path", http.StatusBadRequest)
		return
	}
	file, err := p.root.Open(name)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil || !info.Mode().IsRegular() || info.Size() > maxOutputSize {
		http.Error(w, "Could not read the WAV asset", http.StatusBadRequest)
		return
	}
	w.Header().Set("Content-Type", "audio/wav")
	http.ServeContent(w, r, filepath.Base(name), info.ModTime(), file)
}

func (p *project) save(w http.ResponseWriter, r *http.Request) {
	name, ok := sourcePath(w, r)
	if !ok {
		return
	}
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxSourceSize))
	if err != nil {
		http.Error(w, "The source file exceeds the supported size", http.StatusRequestEntityTooLarge)
		return
	}
	p.mu.Lock()
	defer p.mu.Unlock()

	current, err := p.root.ReadFile(name)
	switch {
	case err == nil:
		if r.Header.Get("If-Match") != revision(current) {
			http.Error(w, "The file changed on disk. Reopen it or save a copy.", http.StatusPreconditionFailed)
			return
		}
	case errors.Is(err, fs.ErrNotExist):
		if r.Header.Get("If-None-Match") != "*" {
			http.Error(w, "The file was removed from disk. Save it as a new file.", http.StatusPreconditionFailed)
			return
		}
	default:
		http.Error(w, "Could not access the project file", http.StatusForbidden)
		return
	}

	if err := p.replace(name, data); err != nil {
		http.Error(w, "Could not save the project file", http.StatusInternalServerError)
		return
	}
	w.Header().Set("ETag", revision(data))
	w.WriteHeader(http.StatusNoContent)
}

func (p *project) saveSourceEdits(w http.ResponseWriter, r *http.Request) {
	var edits []struct {
		Path, Revision, Source string
		local                  string
		previous               []byte
	}
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16*maxSourceSize))
	if err := decoder.Decode(&edits); err != nil || len(edits) < 1 || len(edits) > 128 || !errors.Is(decoder.Decode(new(any)), io.EOF) {
		http.Error(w, "Expected 1–128 project source edits", http.StatusBadRequest)
		return
	}
	seen := make(map[string]bool, len(edits))
	p.mu.Lock()
	defer p.mu.Unlock()
	for index := range edits {
		edit := &edits[index]
		local, err := projectPath(edit.Path)
		key := strings.ToLower(local)
		if err != nil || !strings.EqualFold(filepath.Ext(local), ".gspec") || seen[key] || len(edit.Source) > maxSourceSize {
			http.Error(w, "Invalid or duplicate .gspec source edit", http.StatusBadRequest)
			return
		}
		seen[key] = true
		info, err := p.root.Lstat(local)
		if err != nil || !info.Mode().IsRegular() || info.Size() > maxSourceSize {
			http.Error(w, "Could not edit "+edit.Path, http.StatusPreconditionFailed)
			return
		}
		data, err := p.root.ReadFile(local)
		if err != nil || revision(data) != edit.Revision {
			http.Error(w, edit.Path+" changed on disk. Reopen it before renaming.", http.StatusPreconditionFailed)
			return
		}
		edit.local, edit.previous = local, data
	}
	revisions := make(map[string]string, len(edits))
	for index, edit := range edits {
		status := http.StatusInternalServerError
		message := "Could not save " + edit.Path + "."
		current, err := p.root.ReadFile(edit.local)
		if err == nil && revision(current) != edit.Revision {
			err = errors.New("source revision changed")
			status = http.StatusPreconditionFailed
			message = edit.Path + " changed on disk. Reopen it before renaming."
		}
		if err == nil {
			err = p.replace(edit.local, []byte(edit.Source))
		}
		if err != nil {
			var pending []string
			for restore := index - 1; restore >= 0; restore-- {
				prior := edits[restore]
				current, err := p.root.ReadFile(prior.local)
				if err != nil || revision(current) != revisions[prior.Path] || p.replace(prior.local, prior.previous) != nil {
					pending = append(pending, prior.Path)
				}
			}
			if len(pending) > 0 {
				message += " Check partial changes in " + strings.Join(pending, ", ") + "."
			}
			http.Error(w, message, status)
			return
		}
		revisions[edit.Path] = revision([]byte(edit.Source))
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(revisions)
}

func (p *project) writeOutput(w http.ResponseWriter, r *http.Request) {
	filename := r.URL.Query().Get("path")
	local, err := outputFilePath(filename)
	extension := strings.ToLower(path.Ext(filename))
	lower := strings.ToLower(filename)
	if err != nil || (extension != ".wav" && extension != ".zip" && !strings.HasSuffix(lower, ".sound.json") && !strings.HasSuffix(lower, ".levels.json")) {
		http.Error(w, "Expected a .wav, .zip, .sound.json or .levels.json output filename", http.StatusBadRequest)
		return
	}
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxOutputSize))
	if err != nil {
		http.Error(w, "The output exceeds the supported size", http.StatusRequestEntityTooLarge)
		return
	}
	output, err := projectPath(p.output)
	if err != nil {
		http.Error(w, "Invalid output folder", http.StatusInternalServerError)
		return
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	if err := checkPathSpelling(p.root.FS(), path.Join(p.output, filename)); err != nil {
		http.Error(w, err.Error(), http.StatusConflict)
		return
	}
	name := filepath.Join(output, local)
	if r.Header.Get("If-None-Match") == "*" {
		err = p.writeAtomically(name, data, p.root.Link)
	} else {
		err = p.replace(name, data)
	}
	if errors.Is(err, fs.ErrExist) {
		p.recordExport(output, filename, "exists")
		http.Error(w, "The output file already exists", http.StatusPreconditionFailed)
		return
	}
	if err != nil {
		p.recordExport(output, filename, "failed")
		http.Error(w, "Could not write the output file", http.StatusInternalServerError)
		return
	}
	p.recordExport(output, filename, "saved")
	w.WriteHeader(http.StatusNoContent)
}

func (p *project) readOutputFingerprint(w http.ResponseWriter, r *http.Request) {
	filename := r.URL.Query().Get("path")
	local, err := outputFilePath(filename)
	if err != nil || !strings.HasSuffix(filename, ".zip") {
		http.Error(w, "Expected a .zip output filename", http.StatusBadRequest)
		return
	}
	if err := checkPathSpelling(p.root.FS(), path.Join(p.output, filename)); err != nil {
		http.Error(w, err.Error(), http.StatusConflict)
		return
	}
	file, err := p.root.Open(filepath.Join(p.output, local))
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil || info.Size() > maxOutputSize {
		http.NotFound(w, r)
		return
	}
	archive, err := zip.NewReader(file, info.Size())
	if err != nil {
		http.NotFound(w, r)
		return
	}
	report, err := checkArchive(archive, false)
	if err != nil || report.Fingerprint == "" {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("ETag", `"`+report.Fingerprint+`"`)
	w.WriteHeader(http.StatusNoContent)
}

func (p *project) replace(name string, data []byte) error {
	return p.writeAtomically(name, data, p.root.Rename)
}

func (p *project) writeAtomically(name string, data []byte, publish func(string, string) error) error {
	parent := filepath.Dir(name)
	if err := p.root.MkdirAll(parent, 0o755); err != nil {
		return err
	}
	var entropy [12]byte
	if _, err := rand.Read(entropy[:]); err != nil {
		return err
	}
	temporary := filepath.Join(parent, ".gspec-save-"+hex.EncodeToString(entropy[:]))
	file, err := p.root.OpenFile(temporary, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o644)
	if err != nil {
		return err
	}
	defer p.root.Remove(temporary)
	_, writeError := file.Write(data)
	closeError := file.Close()
	if err := errors.Join(writeError, closeError); err != nil {
		return err
	}
	return publish(temporary, name)
}
