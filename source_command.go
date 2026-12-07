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

func runSourceCommand(operation string, args []string, output, diagnostics io.Writer) error {
	flags := flag.NewFlagSet("gspec "+operation, flag.ContinueOnError)
	flags.SetOutput(diagnostics)
	project := flags.String("project", ".", "project directory containing the source and its dependencies")
	browser := flags.String("browser", os.Getenv("GSPEC_BROWSER"), "Chromium, Chrome, or Edge executable")
	timeout := flags.Duration("timeout", time.Minute, "maximum validation time")
	var write *bool
	if operation == "fmt" {
		write = flags.Bool("write", false, "replace the source with its validated block form")
	}
	if err := flags.Parse(args); err != nil {
		if errors.Is(err, flag.ErrHelp) {
			return nil
		}
		return err
	}
	if flags.NArg() != 1 || *timeout <= 0 {
		return fmt.Errorf("usage: gspec %s [options] relative.gspec", operation)
	}
	file := flags.Arg(0)
	if _, err := projectPath(file); err != nil || !strings.HasSuffix(file, ".gspec") {
		return errors.New("expected a project-relative .gspec file")
	}
	payload, err := json.Marshal(map[string]any{"file": file, "operation": operation, "writeSource": write != nil && *write})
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
	if report.Error != "" {
		return fmt.Errorf("%s: %s", file, report.Error)
	}
	if batchErr != nil {
		return batchErr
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
