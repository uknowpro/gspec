package main

import (
	"context"
	"fmt"
	"io"
	"io/fs"
	"maps"
	"os"
	"path/filepath"
	"strings"
	"time"
)

type inputSignature struct {
	Size int64
	Time int64
}

func batchInputs(name string) (map[string]inputSignature, error) {
	result := make(map[string]inputSignature)
	info, err := os.Stat(name)
	if err != nil {
		return nil, err
	}
	result[""] = inputSignature{info.Size(), info.ModTime().UnixNano()}
	directory, _, err := readBatchPlan(name)
	if err != nil {
		return result, err
	}
	project, err := openProject(directory)
	if err != nil {
		return result, err
	}
	defer project.root.Close()
	output := filepath.ToSlash(project.output)
	err = fs.WalkDir(project.root.FS(), ".", func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if entry.IsDir() {
			switch entry.Name() {
			case ".git", ".cache", ".local-tools", "node_modules":
				return fs.SkipDir
			}
			if path == output {
				return fs.SkipDir
			}
			return nil
		}
		if entry.Type() != 0 {
			return nil
		}
		switch strings.ToLower(filepath.Ext(path)) {
		case ".gspec", ".json", ".png", ".wav":
			file, err := entry.Info()
			if err != nil {
				return err
			}
			result[path] = inputSignature{file.Size(), file.ModTime().UnixNano()}
		}
		return nil
	})
	return result, err
}

func watchBatch(ctx context.Context, name, browser string, timeout time.Duration, output, diagnostics io.Writer) error {
	previous, err := batchInputs(name)
	if err != nil {
		return err
	}
	ticker := time.NewTicker(700 * time.Millisecond)
	defer ticker.Stop()
	for {
		if err := executeBatch(ctx, name, browser, timeout, output); err != nil && ctx.Err() == nil {
			fmt.Fprintln(diagnostics, err)
		}
		for unchanged := true; unchanged; {
			select {
			case <-ctx.Done():
				return nil
			case <-ticker.C:
				next, err := batchInputs(name)
				if err != nil {
					continue
				}
				unchanged = maps.Equal(previous, next)
				if !unchanged {
					fmt.Fprintln(diagnostics, "GSpec inputs changed; rebuilding.")
					previous = next
				}
			}
		}
	}
}
