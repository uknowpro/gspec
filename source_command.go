package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"
)

type sourceDiagnostic struct {
	Message   string `json:"message"`
	Line      int    `json:"line,omitempty"`
	Column    int    `json:"column,omitempty"`
	EndColumn int    `json:"endColumn,omitempty"`
}

func runSourceCommand(operation string, args []string, output, diagnostics io.Writer) error {
	flags := flag.NewFlagSet("gspec "+operation, flag.ContinueOnError)
	flags.SetOutput(diagnostics)
	project := flags.String("project", ".", "project directory containing the source and its dependencies")
	browser := flags.String("browser", os.Getenv("GSPEC_BROWSER"), "Chromium, Chrome, or Edge executable")
	timeout := flags.Duration("timeout", time.Minute, "maximum validation time")
	var write, check, jsonOutput bool
	if operation == "fmt" {
		flags.BoolVar(&write, "write", false, "replace the source with its validated block form")
		flags.BoolVar(&check, "check", false, "fail if the source would change without writing")
	}
	if operation == "lint" {
		flags.BoolVar(&jsonOutput, "json", false, "write structured validation diagnostics")
	}
	if err := flags.Parse(args); err != nil {
		if errors.Is(err, flag.ErrHelp) {
			return nil
		}
		return err
	}
	if operation == "migrate" && flags.NArg() > 0 && *timeout > 0 {
		return previewSourceMigration(flags.Args(), *project, *browser, *timeout, output)
	}
	if flags.NArg() != 1 || *timeout <= 0 {
		return fmt.Errorf("usage: gspec %s [options] relative.gspec", operation)
	}
	if write && check {
		return errors.New("choose --write or --check")
	}
	file := flags.Arg(0)
	if _, err := projectPath(file); err != nil || !strings.HasSuffix(file, ".gspec") {
		return errors.New("expected a project-relative .gspec file")
	}
	payload, err := json.Marshal(map[string]any{"file": file, "operation": operation, "writeSource": write, "checkSource": check})
	if err != nil {
		return err
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	var buffer bytes.Buffer
	job := batchJob{file: file, index: 1, data: payload}
	batchErr := executeBatchJobs(ctx, *project, []batchJob{job}, "", *browser, *timeout, &buffer, io.Discard)
	var report batchExportReport
	if err := json.NewDecoder(&buffer).Decode(&report); err != nil {
		if batchErr != nil {
			return batchErr
		}
		return err
	}
	if jsonOutput {
		list := []sourceDiagnostic{}
		if report.Error != "" {
			diagnostic := report.Diagnostic
			if diagnostic == nil {
				diagnostic = &sourceDiagnostic{Message: report.Error}
			}
			list = append(list, *diagnostic)
		}
		body := struct {
			File        string             `json:"file"`
			Valid       bool               `json:"valid"`
			Diagnostics []sourceDiagnostic `json:"diagnostics"`
		}{File: file, Valid: len(list) == 0, Diagnostics: list}
		if err := json.NewEncoder(output).Encode(body); err != nil {
			return err
		}
		return batchErr
	}
	if report.Error != "" {
		return fmt.Errorf("%s: %s", file, report.Error)
	}
	if batchErr != nil {
		return batchErr
	}
	if check {
		if report.FormatChanged {
			return fmt.Errorf("%s requires formatting", file)
		}
		return nil
	}
	if report.Formatted != nil {
		_, err := io.WriteString(output, *report.Formatted)
		return err
	}
	if len(report.Inspection) != 0 {
		_, err := fmt.Fprintln(output, string(report.Inspection))
		return err
	}
	_, err = fmt.Fprintln(output, file+": valid")
	return err
}

func previewSourceMigration(files []string, directory, browser string, timeout time.Duration, output io.Writer) error {
	jobs := make([]batchJob, 0, len(files))
	for _, file := range files {
		if _, err := projectPath(file); err != nil || !strings.HasSuffix(file, ".gspec") {
			return fmt.Errorf("expected a project-relative .gspec file: %q", file)
		}
		body, err := json.Marshal(map[string]string{"file": file, "operation": "migrate"})
		if err != nil {
			return err
		}
		jobs = append(jobs, batchJob{file: file, index: len(jobs) + 1, data: body})
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	var buffer bytes.Buffer
	batchErr := executeBatchJobs(ctx, directory, jobs, "", browser, timeout, &buffer, io.Discard)
	decoder := json.NewDecoder(&buffer)
	for decoder.More() {
		var report batchExportReport
		if err := decoder.Decode(&report); err != nil {
			return err
		}
		if len(report.Inspection) != 0 {
			if _, err := fmt.Fprintln(output, string(report.Inspection)); err != nil {
				return err
			}
		}
	}
	return batchErr
}
