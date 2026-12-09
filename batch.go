package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"syscall"
	"time"
)

type batchJob struct {
	file    string
	profile string
	index   int
	data    json.RawMessage
	// web is a folder, relative to the jobs file, that receives a web catalog of this job's
	// output (the job's "web" field); webRuntime copies the runtime files there as well.
	web        string
	webRuntime bool
}

type batchResult struct {
	Level         *int              `json:"level,omitempty"`
	Output        string            `json:"output,omitempty"`
	// Path is Output resolved against the project folder.
	Path          string            `json:"path,omitempty"`
	Cached        *bool             `json:"cached,omitempty"`
	CacheReason   string            `json:"cacheReason,omitempty"`
	Error         string            `json:"error,omitempty"`
	Out           []batchResult     `json:"out,omitempty"`
	Metrics       json.RawMessage   `json:"metrics,omitempty"`
	Inspection    json.RawMessage   `json:"inspection,omitempty"`
	Formatted     *string           `json:"formatted,omitempty"`
	FormatChanged bool              `json:"formatChanged,omitempty"`
	Diagnostic    *sourceDiagnostic `json:"diagnostic,omitempty"`
}

func readBatchPlan(name string) (string, []batchJob, error) {
	file, err := os.Open(name)
	if err != nil {
		return "", nil, err
	}
	defer file.Close()
	if info, err := file.Stat(); err != nil || info.Size() > maxSourceSize {
		return "", nil, errors.New("expected a batch plan file up to 1 MiB")
	}
	var plan struct {
		Project  string                                `json:"project"`
		Jobs     []json.RawMessage                     `json:"jobs"`
		Profiles map[string]map[string]json.RawMessage `json:"profiles"`
	}
	decoder := json.NewDecoder(io.LimitReader(file, maxSourceSize+1))
	if err := decoder.Decode(&plan); err != nil {
		return "", nil, fmt.Errorf("read batch plan: %w", err)
	}
	if err := decoder.Decode(new(any)); !errors.Is(err, io.EOF) || decoder.InputOffset() > maxSourceSize {
		return "", nil, errors.New("expected one JSON batch plan up to 1 MiB")
	}
	if plan.Project == "" || len(plan.Jobs) < 1 || len(plan.Jobs) > 100 {
		return "", nil, errors.New("specify a project and 1–100 export jobs")
	}
	if err := validateBuildProfiles(plan.Profiles); err != nil {
		return "", nil, err
	}
	if !filepath.IsAbs(plan.Project) {
		plan.Project = filepath.Join(filepath.Dir(name), plan.Project)
	}
	jobs := make([]batchJob, 0, len(plan.Jobs))
	for index, raw := range plan.Jobs {
		raw, web, webRuntime, err := takeWebTarget(raw, filepath.Dir(name))
		if err != nil {
			return "", nil, fmt.Errorf("job %d: %w", index+1, err)
		}
		file, profile, encoded, err := normalizeBatchJob(raw, plan.Profiles)
		if err != nil {
			return "", nil, fmt.Errorf("job %d: %w", index+1, err)
		}
		jobs = append(jobs, batchJob{file: file, profile: profile, index: index + 1, data: encoded, web: web, webRuntime: webRuntime})
	}
	return plan.Project, jobs, nil
}

func batchBrowser(preferred string) (string, error) {
	if preferred != "" {
		return exec.LookPath(preferred)
	}
	candidates := []string{"google-chrome-stable", "google-chrome", "chromium", "chromium-browser", "microsoft-edge", "msedge", "chrome"}
	switch runtime.GOOS {
	case "windows":
		for _, key := range []string{"ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"} {
			if base := os.Getenv(key); base != "" {
				candidates = append(candidates, filepath.Join(base, "Microsoft", "Edge", "Application", "msedge.exe"),
					filepath.Join(base, "Google", "Chrome", "Application", "chrome.exe"))
			}
		}
	case "darwin":
		candidates = append(candidates, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
			"/Applications/Chromium.app/Contents/MacOS/Chromium", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge")
	}
	for _, candidate := range candidates {
		if browser, err := exec.LookPath(candidate); err == nil {
			return browser, nil
		}
	}
	return "", errors.New("Chromium, Chrome, or Edge is required; pass its executable with --browser")
}

func batchHandler(jobs []batchJob, token string, reports chan<- batchResult) http.Handler {
	data := make([]json.RawMessage, len(jobs))
	for index, job := range jobs {
		data[index] = job.data
	}
	var mu sync.Mutex
	next := 0
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Get("key") != token {
			http.NotFound(w, r)
			return
		}
		switch r.Method {
		case http.MethodGet:
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(data)
		case http.MethodPost:
			var report struct {
				Index  int         `json:"index"`
				Result batchResult `json:"result"`
			}
			if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 6*maxSourceSize+32768)).Decode(&report); err != nil {
				http.Error(w, "Invalid batch result", http.StatusBadRequest)
				return
			}
			mu.Lock()
			defer mu.Unlock()
			if report.Index != next || next >= len(jobs) {
				http.Error(w, "Unexpected batch result", http.StatusConflict)
				return
			}
			next++
			reports <- report.Result
			w.WriteHeader(http.StatusNoContent)
		default:
			w.Header().Set("Allow", "GET, POST")
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		}
	})
}

func runBatch(args []string, output, diagnostics io.Writer) error {
	flags := flag.NewFlagSet("gspec export", flag.ContinueOnError)
	flags.SetOutput(diagnostics)
	browserFlag := flags.String("browser", os.Getenv("GSPEC_BROWSER"), "Chromium, Chrome, or Edge executable")
	timeout := flags.Duration("timeout", 15*time.Minute, "time limit for the batch")
	watch := flags.Bool("watch", false, "rebuild when project sources or the job file change")
	reportFile := flags.String("report", "", "write each completed job to a new JSONL report")
	retry := flags.String("retry", "", "run only failed jobs from a matching JSONL report")
	progress := flags.Bool("progress", false, "show batch progress on standard error")
	dryRun := flags.Bool("dry-run", false, "check project file paths and print resolved jobs without exporting")
	if err := flags.Parse(args); err != nil {
		if errors.Is(err, flag.ErrHelp) {
			return nil
		}
		return err
	}
	if flags.NArg() != 1 || *timeout <= 0 {
		return errors.New("usage: gspec export [--browser executable] jobs.json")
	}
	if *dryRun {
		if *watch || *retry != "" || *reportFile != "" {
			return errors.New("dry-run cannot be combined with watch, retry or report")
		}
		return previewBatch(flags.Arg(0), output)
	}
	if *watch && (*reportFile != "" || *retry != "") {
		return errors.New("report and retry apply to a single export run")
	}
	if *reportFile != "" {
		file, err := os.OpenFile(*reportFile, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o644)
		if err != nil {
			return fmt.Errorf("create batch report: %w", err)
		}
		defer file.Close()
		output = io.MultiWriter(output, file)
	}
	interrupt, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if *watch {
		return watchBatch(interrupt, flags.Arg(0), *browserFlag, *timeout, output, diagnostics)
	}
	if !*progress {
		diagnostics = io.Discard
	}
	return executeBatchReport(interrupt, flags.Arg(0), *browserFlag, *timeout, output, diagnostics, *retry)
}

func executeBatch(parent context.Context, plan, browserFlag string, timeout time.Duration, output io.Writer) error {
	return executeBatchReport(parent, plan, browserFlag, timeout, output, io.Discard, "")
}

func executeBatchReport(parent context.Context, plan, browserFlag string, timeout time.Duration, output, diagnostics io.Writer, retry string) error {
	projectPath, jobs, err := readBatchPlan(plan)
	if err != nil {
		return err
	}
	digest := batchPlanDigest(jobs)
	if retry != "" {
		jobs, err = failedBatchJobs(retry, digest, jobs)
		if err != nil {
			return err
		}
		if len(jobs) == 0 {
			fmt.Fprintln(diagnostics, "No failed jobs to retry.")
			return nil
		}
	}
	return executeBatchJobs(parent, projectPath, jobs, digest, browserFlag, timeout, output, diagnostics)
}

func previewBatch(plan string, output io.Writer) error {
	projectPath, jobs, err := readBatchPlan(plan)
	if err != nil {
		return err
	}
	project, err := openProject(projectPath)
	if err != nil {
		return err
	}
	defer project.root.Close()
	encoder := json.NewEncoder(output)
	for _, job := range jobs {
		info, err := project.root.Stat(job.file)
		if err != nil || !info.Mode().IsRegular() || info.Size() > maxSourceSize {
			return fmt.Errorf("job %d: unavailable source %q", job.index, job.file)
		}
		if err := encoder.Encode(struct {
			Job      int             `json:"job"`
			Settings json.RawMessage `json:"settings"`
		}{job.index, job.data}); err != nil {
			return err
		}
	}
	return nil
}

func executeBatchJobs(parent context.Context, projectPath string, jobs []batchJob, digest, browserFlag string, timeout time.Duration, output, diagnostics io.Writer) error {
	project, err := openProject(projectPath)
	if err != nil {
		return err
	}
	defer project.root.Close()
	browser, err := batchBrowser(browserFlag)
	if err != nil {
		return err
	}
	profile, err := os.MkdirTemp("", "gspec-batch-browser-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(profile)
	listener, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		return err
	}
	defer listener.Close()
	var entropy [24]byte
	if _, err := rand.Read(entropy[:]); err != nil {
		return err
	}
	token := hex.EncodeToString(entropy[:])
	reports := make(chan batchResult, len(jobs))
	router := http.NewServeMux()
	router.Handle("/api/batch", batchHandler(jobs, token, reports))
	router.Handle("/", editorHandler())
	server := &http.Server{Handler: project.handler(router), ReadHeaderTimeout: 5 * time.Second}
	defer server.Close()
	go server.Serve(listener)

	ctx, cancel := context.WithTimeout(parent, timeout)
	defer cancel()
	url := "http://" + listener.Addr().String() + "/?batch=1&key=" + token
	if digest == "" {
		url += "&authoring=1"
	}
	command := exec.CommandContext(ctx, browser, "--headless=new", "--disable-gpu", "--disable-background-networking", "--disable-component-update",
		"--disable-extensions", "--disable-sync", "--no-first-run", "--no-default-browser-check", "--user-data-dir="+profile, url)
	command.Stderr = diagnostics
	command.WaitDelay = 2 * time.Second
	if err := command.Start(); err != nil {
		return fmt.Errorf("start batch browser: %w", err)
	}
	process := make(chan error, 1)
	go func() { process <- command.Wait(); close(process) }()
	defer func() { cancel(); <-process }()
	encoder := json.NewEncoder(output)
	failures := 0
	root, _ := filepath.Abs(projectPath)
	resolve := func(result *batchResult) {
		if result.Output != "" {
			result.Path = filepath.Join(root, filepath.FromSlash(result.Output))
		}
		for index := range result.Out {
			if result.Out[index].Output != "" {
				result.Out[index].Path = filepath.Join(root, filepath.FromSlash(result.Out[index].Output))
			}
		}
	}
	fmt.Fprintf(diagnostics, "Building %d job(s). Ctrl+C cancels the remaining jobs.\n", len(jobs))
	for position, job := range jobs {
		select {
		case result := <-reports:
			resolve(&result)
			if result.Error == "" && job.web != "" {
				if err := buildJobWebCatalog(job, result, diagnostics); err != nil {
					result.Error = "web catalog: " + err.Error()
				}
			}
			if result.Error != "" {
				failures++
			}
			if err := encoder.Encode(batchExportReport{Job: job.index, Total: len(jobs), Plan: digest,
				File: job.file, Profile: job.profile, batchResult: result}); err != nil {
				return err
			}
			status := "completed"
			if result.Error != "" {
				status = "failed"
			} else if result.Cached != nil && *result.Cached {
				status = "cached"
			}
			location := job.file
			if result.Diagnostic != nil {
				location = fmt.Sprintf("%s:%d:%d", location, result.Diagnostic.Line, result.Diagnostic.Column)
			}
			var paths []string
			if result.Output != "" {
				paths = append(paths, result.Output)
			}
			for _, item := range result.Out {
				if item.Output != "" {
					paths = append(paths, item.Output)
				}
			}
			if len(paths) > 0 {
				location += " -> " + strings.Join(paths, ", ")
			}
			fmt.Fprintf(diagnostics, "[%d/%d] %s %s\n", position+1, len(jobs), status, location)
		case err := <-process:
			if err != nil {
				return fmt.Errorf("the batch browser exited: %w", err)
			}
			return errors.New("the batch browser exited before rendering all jobs")
		case <-ctx.Done():
			return ctx.Err()
		}
	}
	if failures > 0 {
		return fmt.Errorf("%d batch job(s) failed", failures)
	}
	return nil
}
