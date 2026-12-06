package main

import (
	"archive/zip"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"path"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

type buildProvenance struct {
	Version      int             `json:"version"`
	Source       string          `json:"source"`
	Preset       string          `json:"preset,omitempty"`
	Profile      string          `json:"profile,omitempty"`
	Options      json.RawMessage `json:"options,omitempty"`
	Dependencies []string        `json:"dependencies,omitempty"`
}

type managedBuild struct {
	Archive     string    `json:"archive"`
	Fingerprint string    `json:"fingerprint"`
	Modified    time.Time `json:"modified"`
	buildProvenance
}

func runBuilds(args []string, output, diagnostics io.Writer) error {
	if len(args) < 1 {
		return errors.New("usage: gspec builds list|clean|bundle|unpack")
	}
	switch args[0] {
	case "bundle":
		return runPackSetExport(args[1:], output, diagnostics)
	case "unpack":
		return runPackSetUnpack(args[1:], output, diagnostics)
	case "gamemaker":
		return runGameMakerExport(args[1:], output, diagnostics)
	}
	if args[0] != "list" && args[0] != "clean" {
		return fmt.Errorf("unknown build operation: %s", args[0])
	}
	flags := flag.NewFlagSet("gspec builds "+args[0], flag.ContinueOnError)
	flags.SetOutput(diagnostics)
	projectDir := flags.String("project", ".", "project directory")
	retain := flags.Int("keep", 2, "number of versions to retain for each output")
	apply := flags.Bool("apply", false, "remove the obsolete managed archives")
	if err := flags.Parse(args[1:]); errors.Is(err, flag.ErrHelp) {
		return nil
	} else if err != nil {
		return err
	}
	if flags.NArg() != 0 || *retain < 1 || args[0] != "clean" && *apply {
		return errors.New("choose a project directory and retain at least one managed build")
	}
	p, err := openProject(*projectDir)
	if err != nil {
		return err
	}
	defer p.root.Close()
	builds, err := p.managedBuilds()
	if err != nil {
		return err
	}
	encoder := json.NewEncoder(output)
	if args[0] == "list" {
		for _, build := range builds {
			if err := encoder.Encode(build); err != nil {
				return err
			}
		}
		return nil
	}
	seen := make(map[string]int)
	for _, build := range builds {
		base := strings.TrimSuffix(build.Archive, "--"+build.Fingerprint[:20]+".zip")
		identity := strings.Join([]string{base, build.Source, build.Profile, build.Preset, string(build.Options)}, "\x00")
		seen[identity]++
		if seen[identity] <= *retain {
			continue
		}
		local, err := projectPath(build.Archive)
		if err != nil {
			return err
		}
		action := "would-remove"
		if *apply {
			current, err := p.readManagedBuild(build.Archive)
			if err != nil || current.Fingerprint != build.Fingerprint || !current.Modified.Equal(build.Modified) {
				return fmt.Errorf("build changed before cleanup: %q", build.Archive)
			}
			if err := p.root.Remove(local); err != nil {
				return err
			}
			action = "removed"
		}
		if err := encoder.Encode(struct {
			Action string `json:"action"`
			managedBuild
		}{Action: action, managedBuild: build}); err != nil {
			return err
		}
	}
	return nil
}

func (p *project) managedBuilds() ([]managedBuild, error) {
	var outputs []managedBuild
	err := fs.WalkDir(p.root.FS(), p.output, func(name string, entry fs.DirEntry, failure error) error {
		if failure != nil {
			return failure
		}
		if !entry.Type().IsRegular() || !strings.HasSuffix(name, ".zip") {
			return nil
		}
		build, err := p.readManagedBuild(name)
		if err != nil {
			return nil
		}
		outputs = append(outputs, build)
		return nil
	})
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return nil, err
	}
	sort.Slice(outputs, func(i, j int) bool {
		if outputs[i].Modified.Equal(outputs[j].Modified) {
			return outputs[i].Archive < outputs[j].Archive
		}
		return outputs[i].Modified.After(outputs[j].Modified)
	})
	return outputs, nil
}

func (p *project) readManagedBuild(name string) (managedBuild, error) {
	build := managedBuild{Archive: name}
	file, err := p.root.Open(filepath.FromSlash(name))
	if err != nil {
		return build, err
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil || !info.Mode().IsRegular() || info.Size() > maxOutputSize {
		return build, errors.New("invalid build output")
	}
	archive, err := zip.NewReader(file, info.Size())
	if err != nil {
		return build, err
	}
	if err := decodeZipJSON(archive, "gspec-provenance.json", &build.buildProvenance, 1<<20); err != nil {
		return build, err
	}
	report, err := checkArchive(archive, false)
	if err != nil || len(report.Fingerprint) != 64 || !strings.HasSuffix(path.Base(name), "--"+report.Fingerprint[:20]+".zip") ||
		build.Version != 1 || !strings.HasSuffix(build.Source, ".gspec") {
		return build, errors.New("expected a managed GSpec output")
	}
	build.Fingerprint = report.Fingerprint
	build.Modified = info.ModTime().UTC()
	return build, nil
}

func decodeZipJSON(archive *zip.Reader, name string, value any, limit uint64) error {
	var matched *zip.File
	for _, file := range archive.File {
		if file.Name == name {
			if matched != nil {
				return errors.New("duplicate ZIP metadata")
			}
			matched = file
		}
	}
	if matched == nil || matched.UncompressedSize64 > limit {
		return fmt.Errorf("missing or oversized ZIP metadata %q", name)
	}
	reader, err := matched.Open()
	if err != nil {
		return err
	}
	defer reader.Close()
	decoder := json.NewDecoder(reader)
	if err := decoder.Decode(value); err != nil {
		return err
	}
	if err := decoder.Decode(new(any)); !errors.Is(err, io.EOF) {
		return errors.New("unexpected trailing ZIP metadata")
	}
	return nil
}
