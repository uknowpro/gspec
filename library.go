package main

import (
	"archive/zip"
	"bytes"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"path"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
)

const libraryManifestFile = "gspec-library.json"

var libraryID = regexp.MustCompile(`^[a-z][a-z0-9_-]{0,63}$`)
var libraryVersion = regexp.MustCompile(`^(0|[1-9][0-9]{0,7})\.(0|[1-9][0-9]{0,7})\.(0|[1-9][0-9]{0,7})$`)

type libraryFile struct {
	Path string `json:"path"`
	Hash string `json:"sha256"`
}

type libraryManifest struct {
	Format         int           `json:"format"`
	ID             string        `json:"id"`
	Version        string        `json:"version"`
	Origin         string        `json:"origin"`
	License        string        `json:"license"`
	Redistribution string        `json:"redistribution"`
	Requirements   []string      `json:"requirements,omitempty"`
	Files          []libraryFile `json:"files"`
}

func (m libraryManifest) valid() bool {
	if m.Format != 1 || !libraryID.MatchString(m.ID) || !libraryVersion.MatchString(m.Version) ||
		strings.TrimSpace(m.Origin) == "" || strings.TrimSpace(m.License) == "" || strings.TrimSpace(m.Redistribution) == "" ||
		len(m.Files) == 0 || len(m.Files) > 1024 {
		return false
	}
	seen := map[string]bool{}
	for _, file := range m.Files {
		local := strings.ToLower(file.Path)
		_, pathError := projectPath(file.Path)
		_, hashError := hex.DecodeString(file.Hash)
		if pathError != nil || hashError != nil || len(file.Hash) != 64 || local == libraryManifestFile || seen[local] {
			return false
		}
		seen[local] = true
	}
	for _, name := range m.Requirements {
		if !libraryID.MatchString(name) {
			return false
		}
	}
	return true
}

func runLibrary(args []string, output, diagnostics io.Writer) error {
	if len(args) == 0 {
		return errors.New("usage: gspec library <pack|preview|install|affected|relink>")
	}
	flags := flag.NewFlagSet("gspec library "+args[0], flag.ContinueOnError)
	flags.SetOutput(diagnostics)
	projectDir := flags.String("project", ".", "GSpec project root")
	target := flags.String("output", "", "Library ZIP or a new relinked source")
	id := flags.String("id", "", "pack ID")
	version := flags.String("version", "", "immutable pack revision")
	origin := flags.String("origin", "", "author or source URL")
	license := flags.String("license", "", "applicable license")
	redistribution := flags.String("redistribution", "", "redistribution terms")
	requirements := flags.String("requires", "", "comma-separated engine features")
	if err := flags.Parse(args[1:]); err != nil {
		if errors.Is(err, flag.ErrHelp) {
			return nil
		}
		return err
	}
	p, err := openProject(*projectDir)
	if err != nil {
		return err
	}
	defer p.root.Close()
	switch args[0] {
	case "pack":
		m := libraryManifest{Format: 1, ID: *id, Version: *version, Origin: *origin, License: *license, Redistribution: *redistribution}
		if *requirements != "" {
			for _, name := range strings.Split(*requirements, ",") {
				m.Requirements = append(m.Requirements, strings.TrimSpace(name))
			}
		}
		return p.packLibrary(m, flags.Args(), *target)
	case "preview", "install":
		if flags.NArg() != 1 {
			return errors.New("specify one library ZIP")
		}
		return p.receiveLibrary(flags.Arg(0), args[0] == "install", output)
	case "affected":
		if flags.NArg() != 1 {
			return errors.New("specify one project-relative component path")
		}
		return p.libraryAffected(flags.Arg(0), output)
	case "relink":
		if flags.NArg() != 3 {
			return errors.New("specify source.gspec, the old path, and a project-relative replacement")
		}
		return p.relinkLibrary(flags.Arg(0), flags.Arg(1), flags.Arg(2), *target, output)
	}
	return errors.New("unknown library command")
}

func libraryHash(data []byte) string { return fmt.Sprintf("%x", sha256.Sum256(data)) }

func (p *project) packLibrary(m libraryManifest, names []string, target string) error {
	if !strings.HasSuffix(target, ".zip") || len(names) == 0 || len(names) > 1024 {
		return errors.New("specify a ZIP output and 1–1024 project-relative files")
	}
	files := make(map[string][]byte)
	total := 0
	for _, name := range names {
		local, err := projectPath(name)
		if err != nil {
			return err
		}
		info, err := p.root.Stat(local)
		if err != nil || !info.Mode().IsRegular() || info.Size() > int64(maxOutputSize-total) {
			return fmt.Errorf("unreadable or oversized pack file: %s", name)
		}
		body, err := p.root.ReadFile(local)
		if err != nil {
			return err
		}
		hash := libraryHash(body)
		m.Files = append(m.Files, libraryFile{Path: name, Hash: hash})
		if _, seen := files[hash]; !seen {
			total += len(body)
			if total > maxOutputSize {
				return errors.New("the pack exceeds 128 MiB")
			}
			files[hash] = body
		}
	}
	if !m.valid() {
		return errors.New("expected a unique pack ID, numeric version, origin, license and redistribution terms")
	}
	sort.Slice(m.Files, func(i, j int) bool { return m.Files[i].Path < m.Files[j].Path })
	return publishZip(target, func(writer *zip.Writer) error {
		entry, err := writer.Create(libraryManifestFile)
		if err != nil {
			return err
		}
		if err := json.NewEncoder(entry).Encode(m); err != nil {
			return err
		}
		written := make(map[string]bool)
		for _, file := range m.Files {
			if written[file.Hash] {
				continue
			}
			written[file.Hash] = true
			entry, err := writer.Create("blobs/" + file.Hash)
			if err != nil {
				return err
			}
			if _, err := entry.Write(files[file.Hash]); err != nil {
				return err
			}
		}
		return nil
	})
}

func (p *project) receiveLibrary(filename string, install bool, output io.Writer) error {
	archive, err := zip.OpenReader(filename)
	if err != nil {
		return err
	}
	defer archive.Close()
	var m libraryManifest
	if err := decodeZipJSON(&archive.Reader, libraryManifestFile, &m, maxSourceSize); err != nil {
		return err
	}
	if !m.valid() || len(archive.File) > len(m.Files)+1 {
		return errors.New("invalid library manifest")
	}
	seen := map[string][]byte{}
	blobs := map[string][]byte{}
	total := 0
	for _, file := range m.Files {
		body, cached := blobs[file.Hash]
		if !cached {
			f, err := archive.Open("blobs/" + file.Hash)
			if err != nil {
				return fmt.Errorf("missing library blob: %s", file.Path)
			}
			body, err = io.ReadAll(io.LimitReader(f, int64(maxOutputSize-total)+1))
			f.Close()
			if err != nil || len(body) > maxOutputSize-total || libraryHash(body) != file.Hash {
				return fmt.Errorf("library file verification failed: %s", file.Path)
			}
			total += len(body)
			blobs[file.Hash] = body
		}
		seen[file.Path] = body
	}
	if len(archive.File) != len(blobs)+1 {
		return errors.New("unexpected library archive entries")
	}
	root := "gspec-library/" + m.ID + "/" + m.Version
	status := map[string]string{}
	exists := false
	if _, err := p.root.Stat(filepath.FromSlash(root)); err == nil {
		exists = true
	} else if !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	for _, file := range m.Files {
		state := "add"
		local := filepath.FromSlash(path.Join(root, file.Path))
		if info, err := p.root.Stat(local); err == nil {
			state = "conflict"
			if info.Mode().IsRegular() && info.Size() == int64(len(seen[file.Path])) {
				if body, err := p.root.ReadFile(local); err == nil && libraryHash(body) == file.Hash {
					state = "identical"
				}
			}
		}
		status[file.Path] = state
	}
	if install {
		if exists {
			return errors.New("this immutable revision already exists; inspect it with library preview")
		}
		if err := p.installLibrary(root, m, seen); err != nil {
			return err
		}
	}
	return json.NewEncoder(output).Encode(map[string]any{"directory": root, "manifest": m, "files": status, "installed": install})
}

func (p *project) installLibrary(root string, manifest libraryManifest, files map[string][]byte) error {
	var entropy [12]byte
	if _, err := rand.Read(entropy[:]); err != nil {
		return err
	}
	local := filepath.FromSlash(root)
	parent := filepath.Dir(local)
	if err := p.root.MkdirAll(parent, 0o755); err != nil {
		return err
	}
	staging := filepath.Join(parent, ".install-"+hex.EncodeToString(entropy[:]))
	if err := p.root.Mkdir(staging, 0o755); err != nil {
		return err
	}
	defer p.root.RemoveAll(staging)
	for path, body := range files {
		name := filepath.Join(staging, filepath.FromSlash(path))
		if err := p.root.MkdirAll(filepath.Dir(name), 0o755); err != nil {
			return err
		}
		if err := p.root.WriteFile(name, body, 0o644); err != nil {
			return err
		}
	}
	snapshot, err := json.MarshalIndent(manifest, "", "  ")
	if err != nil {
		return err
	}
	if err := p.root.WriteFile(filepath.Join(staging, libraryManifestFile), snapshot, 0o644); err != nil {
		return err
	}
	return p.root.Rename(staging, local)
}

// GSpec statements keep relative dependencies and media paths in project-root coordinates.
func libraryReference(ref string) *regexp.Regexp {
	return regexp.MustCompile(`(?m)(["\t =])` + regexp.QuoteMeta(ref) + `(["\t ,\r\n}]|$)`)
}

func (p *project) libraryAffected(component string, output io.Writer) error {
	if _, err := projectPath(component); err != nil {
		return err
	}
	matcher := libraryReference(component)
	sources, exports := []string{}, []string{}
	err := fs.WalkDir(p.root.FS(), ".", func(name string, item fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if item.IsDir() && name != "." && (strings.HasPrefix(item.Name(), ".") || item.Name() == "node_modules") {
			return fs.SkipDir
		}
		if item.IsDir() || !item.Type().IsRegular() || name == component {
			return nil
		}
		info, err := item.Info()
		if err != nil {
			return err
		}
		switch path.Ext(name) {
		case ".gspec":
			if info.Size() > maxSourceSize {
				return nil
			}
			body, err := fs.ReadFile(p.root.FS(), name)
			if err != nil {
				return err
			}
			if matcher.Match(body) {
				sources = append(sources, name)
			}
		case ".zip":
			if info.Size() > maxOutputSize {
				return nil
			}
			file, err := p.root.Open(filepath.FromSlash(name))
			if err != nil {
				return err
			}
			defer file.Close()
			archive, err := zip.NewReader(file, info.Size())
			if err != nil {
				return nil
			}
			var trace struct {
				Source              string
				Dependencies, Media []string
			}
			if decodeZipJSON(archive, "gspec-provenance.json", &trace, maxSourceSize) == nil {
				for _, dependency := range append(append(trace.Dependencies, trace.Media...), trace.Source) {
					if dependency == component {
						exports = append(exports, name)
						break
					}
				}
			}
		}
		return nil
	})
	if err != nil {
		return err
	}
	return json.NewEncoder(output).Encode(map[string]any{"dependency": component, "sources": sources, "exports": exports})
}

func (p *project) relinkLibrary(source, old, relocated, destination string, output io.Writer) error {
	if !strings.HasSuffix(source, ".gspec") || old == "" || strings.ContainsAny(old, "\r\n\"\t") {
		return errors.New("expected a GSpec source and one literal reference")
	}
	local, err := projectPath(source)
	if err != nil {
		return err
	}
	next, err := projectPath(relocated)
	if err != nil || strings.ContainsAny(relocated, " \"$,{}") {
		return errors.New("expected a literal project-relative path")
	}
	if info, err := p.root.Stat(next); err != nil || !info.Mode().IsRegular() {
		return errors.New("replacement file is missing")
	}
	info, err := p.root.Stat(local)
	if err != nil || !info.Mode().IsRegular() || info.Size() > maxSourceSize {
		return errors.New("unreadable source")
	}
	original, err := p.root.ReadFile(local)
	if err != nil {
		return err
	}
	matcher := libraryReference(old)
	revised := matcher.ReplaceAllFunc(original, func(match []byte) []byte {
		return bytes.Replace(match, []byte(old), []byte(relocated), 1)
	})
	if bytes.Equal(original, revised) {
		return errors.New("reference was not found")
	}
	if destination == "" {
		_, err := output.Write(revised)
		return err
	}
	outputPath, err := projectPath(destination)
	if err != nil || !strings.HasSuffix(destination, ".gspec") {
		return errors.New("expected a new project-relative .gspec destination")
	}
	if err := p.writeAtomically(outputPath, revised, p.root.Link); err != nil {
		return err
	}
	_, err = fmt.Fprintln(output, destination)
	return err
}
