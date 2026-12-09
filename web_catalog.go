package main

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"runtime/debug"
	"sort"
	"strconv"
	"strings"
)

// The browser game runtime that `gspec web --runtime` copies next to a catalog, so a game can
// pin the GSpec version it was built with without a source checkout.
//
//go:embed integrations/web/gspec-web.mjs integrations/web/audio-mixer.mjs runtime/web-pack-player.mjs
var webRuntimeFiles embed.FS

var (
	plainWebName  = regexp.MustCompile(`^[\w.-]+$`)
	archiveSuffix = regexp.MustCompile(`--[0-9a-f]{20}$`)
)

const maxWebEntry = 256 << 20

func validWebName(name string) bool {
	return plainWebName.MatchString(name) && name != "." && name != ".."
}

// webBuildStamp names the GSpec build that wrote a catalog: the release version and, when the
// binary was built from a git checkout, its commit.
func webBuildStamp() map[string]any {
	stamp := map[string]any{"version": strings.TrimSpace(releaseVersion)}
	if info, ok := debug.ReadBuildInfo(); ok {
		for _, setting := range info.Settings {
			switch setting.Key {
			case "vcs.revision":
				stamp["commit"] = setting.Value
			case "vcs.modified":
				stamp["modified"] = setting.Value == "true"
			}
		}
	}
	return stamp
}

func runWeb(args []string, output, diagnostics io.Writer) error {
	flags := flag.NewFlagSet("gspec web", flag.ContinueOnError)
	flags.SetOutput(diagnostics)
	folder := flags.String("output", "", "web folder that receives catalog.json and the effect files")
	withRuntime := flags.Bool("runtime", false, "also copy gspec-web.mjs, audio-mixer.mjs and web-pack-player.mjs")
	if err := flags.Parse(args); err != nil {
		if errors.Is(err, flag.ErrHelp) {
			return nil
		}
		return err
	}
	if *folder == "" || flags.NArg() == 0 {
		return errors.New("usage: gspec web --output <folder> [--runtime] <archive.zip|effect.levels.json>...")
	}
	return buildWebCatalog(*folder, flags.Args(), *withRuntime, output)
}

func readWebArchive(name string) (map[string]*zip.File, func() error, error) {
	reader, err := zip.OpenReader(name)
	if err != nil {
		return nil, nil, fmt.Errorf("%s: %w", name, err)
	}
	files := map[string]*zip.File{}
	for _, file := range reader.File {
		if !strings.HasSuffix(file.Name, "/") {
			files[file.Name] = file
		}
	}
	return files, reader.Close, nil
}

func readZipFile(file *zip.File) ([]byte, error) {
	if file.UncompressedSize64 > maxWebEntry {
		return nil, fmt.Errorf("ZIP entry too large: %s", file.Name)
	}
	reader, err := file.Open()
	if err != nil {
		return nil, err
	}
	defer reader.Close()
	return io.ReadAll(io.LimitReader(reader, maxWebEntry+1))
}

type extractedManifest struct {
	name string
	file string
}

// extractWebArchive writes each frame manifest of an archive and the files it names into
// folder. With sharedAudio set, sounds go to sharedAudio (the parent folder) under a content
// hash, so levels whose sound did not change share one file.
func extractWebArchive(archive, folder, sharedAudio string) ([]extractedManifest, error) {
	files, closeArchive, err := readWebArchive(archive)
	if err != nil {
		return nil, err
	}
	defer closeArchive()
	var manifests []string
	for name := range files {
		if strings.HasSuffix(name, ".frames.json") {
			manifests = append(manifests, name)
		}
	}
	sort.Strings(manifests)
	if len(manifests) == 0 {
		return nil, fmt.Errorf("%s has no .frames.json; export a visual job", archive)
	}
	if err := os.MkdirAll(folder, 0o755); err != nil {
		return nil, err
	}
	var written []extractedManifest
	for _, name := range manifests {
		directory := ""
		if at := strings.LastIndex(name, "/"); at >= 0 {
			directory = name[:at+1]
		}
		raw, err := readZipFile(files[name])
		if err != nil {
			return nil, err
		}
		var manifest map[string]any
		if err := json.Unmarshal(raw, &manifest); err != nil {
			return nil, fmt.Errorf("%s: %w", name, err)
		}
		needed := map[string]bool{}
		atlas, _ := manifest["atlas"].(string)
		frames, _ := manifest["frames"].([]any)
		for _, item := range frames {
			frame, _ := item.(map[string]any)
			file, _ := frame["file"].(string)
			if file == "" {
				file = atlas
			}
			needed[file] = true
		}
		audio, _ := manifest["audio"].(string)
		copyFile := func(item, target string) ([]byte, error) {
			if !validWebName(item) {
				return nil, fmt.Errorf("unexpected file reference %s in %s", item, name)
			}
			entry := files[directory+item]
			if entry == nil {
				return nil, fmt.Errorf("%s is missing %s", archive, directory+item)
			}
			data, err := readZipFile(entry)
			if err != nil {
				return nil, err
			}
			return data, os.WriteFile(target, data, 0o644)
		}
		for item := range needed {
			if _, err := copyFile(item, filepath.Join(folder, item)); err != nil {
				return nil, err
			}
		}
		rewritten := raw
		if audio != "" {
			if sharedAudio == "" {
				if _, err := copyFile(audio, filepath.Join(folder, audio)); err != nil {
					return nil, err
				}
			} else {
				if !validWebName(audio) || files[directory+audio] == nil {
					return nil, fmt.Errorf("%s is missing %s", archive, directory+audio)
				}
				data, err := readZipFile(files[directory+audio])
				if err != nil {
					return nil, err
				}
				shared := sharedAudioName(audio, data)
				if err := os.WriteFile(filepath.Join(sharedAudio, shared), data, 0o644); err != nil {
					return nil, err
				}
				manifest["audio"] = "../" + shared
				if rewritten, err = json.MarshalIndent(manifest, "", "  "); err != nil {
					return nil, err
				}
				rewritten = append(rewritten, '\n')
			}
		}
		target := filepath.Join(folder, path.Base(name))
		if err := os.WriteFile(target, rewritten, 0o644); err != nil {
			return nil, err
		}
		written = append(written, extractedManifest{strings.TrimSuffix(path.Base(name), ".frames.json"), target})
	}
	return written, nil
}

// sharedAudioName is "<stem>-<first 12 hex digits of SHA-256>.<ext>".
func sharedAudioName(name string, data []byte) string {
	sum := sha256.Sum256(data)
	extension := path.Ext(name)
	return strings.TrimSuffix(name, extension) + "-" + hex.EncodeToString(sum[:])[:12] + extension
}

func webPath(from, to string) (string, error) {
	relative, err := filepath.Rel(from, to)
	return filepath.ToSlash(relative), err
}

func buildWebCatalog(output string, inputs []string, withRuntime bool, log io.Writer) error {
	output, err := filepath.Abs(output)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(output, 0o755); err != nil {
		return err
	}
	catalogFile := filepath.Join(output, "catalog.json")
	catalog := map[string]any{"version": 1, "kind": "gspec-web-catalog"}
	if data, err := os.ReadFile(catalogFile); err == nil {
		if err := json.Unmarshal(data, &catalog); err != nil {
			return fmt.Errorf("%s: %w", catalogFile, err)
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		return err
	}
	effects, _ := catalog["effects"].(map[string]any)
	if effects == nil {
		effects = map[string]any{}
	}
	for _, input := range inputs {
		switch {
		case strings.HasSuffix(input, ".levels.json"):
			data, err := os.ReadFile(input)
			if err != nil {
				return err
			}
			var levels struct {
				Kind   string `json:"kind"`
				Effect string `json:"effect"`
				Levels []struct {
					Level   int    `json:"level"`
					Archive string `json:"archive"`
				} `json:"levels"`
			}
			if err := json.Unmarshal(data, &levels); err != nil || levels.Kind != "gspec-levels" || levels.Levels == nil || !validWebName(levels.Effect) {
				return fmt.Errorf("%s is not a GSpec levels manifest", input)
			}
			entry := map[string]any{}
			if previous, ok := effects[levels.Effect].(map[string]any); ok {
				for key, value := range previous {
					entry[key] = value
				}
			}
			delete(entry, "frames")
			// The effect folder belongs to this build: clear it so files of removed levels
			// and old shared sounds do not linger.
			effectFolder := filepath.Join(output, levels.Effect)
			if err := os.RemoveAll(effectFolder); err != nil {
				return err
			}
			if err := os.MkdirAll(effectFolder, 0o755); err != nil {
				return err
			}
			levelEntries := map[string]any{}
			var names []string
			for _, item := range levels.Levels {
				written, err := extractWebArchive(filepath.Join(filepath.Dir(input), filepath.FromSlash(item.Archive)),
					filepath.Join(effectFolder, "level-"+strconv.Itoa(item.Level)), effectFolder)
				if err != nil {
					return err
				}
				relative, err := webPath(output, written[0].file)
				if err != nil {
					return err
				}
				levelEntries[strconv.Itoa(item.Level)] = relative
				names = append(names, strconv.Itoa(item.Level))
			}
			entry["levels"] = levelEntries
			effects[levels.Effect] = entry
			fmt.Fprintf(log, "%s: levels %s\n", levels.Effect, strings.Join(names, ", "))
		case strings.HasSuffix(input, ".zip"):
			stem := archiveSuffix.ReplaceAllString(strings.TrimSuffix(filepath.Base(input), ".zip"), "")
			written, err := extractWebArchive(input, filepath.Join(output, stem), "")
			if err != nil {
				return err
			}
			for _, item := range written {
				entry := map[string]any{}
				if previous, ok := effects[item.name].(map[string]any); ok {
					for key, value := range previous {
						entry[key] = value
					}
				}
				relative, err := webPath(output, item.file)
				if err != nil {
					return err
				}
				entry["frames"] = relative
				effects[item.name] = entry
				fmt.Fprintf(log, "%s: %s\n", item.name, relative)
			}
		default:
			return fmt.Errorf("expected .zip or .levels.json inputs: %s", input)
		}
	}
	catalog["effects"] = effects
	catalog["gspec"] = webBuildStamp()
	encoded, err := json.MarshalIndent(catalog, "", "  ")
	if err != nil {
		return err
	}
	if err := os.WriteFile(catalogFile, append(encoded, '\n'), 0o644); err != nil {
		return err
	}
	if withRuntime {
		header := webRuntimeHeader(webBuildStamp())
		for source, target := range map[string]string{
			"integrations/web/gspec-web.mjs":   "gspec-web.mjs",
			"integrations/web/audio-mixer.mjs": "audio-mixer.mjs",
			"runtime/web-pack-player.mjs":      "web-pack-player.mjs",
		} {
			data, err := webRuntimeFiles.ReadFile(source)
			if err != nil {
				return err
			}
			if err := os.WriteFile(filepath.Join(output, target), append([]byte(header), data...), 0o644); err != nil {
				return err
			}
		}
		fmt.Fprintln(log, "runtime: gspec-web.mjs, audio-mixer.mjs, web-pack-player.mjs")
	}
	return nil
}

// webRuntimeHeader is the first line of each copied runtime file, so a game can tell which
// GSpec build it pinned. build-catalog.mjs writes the same line.
func webRuntimeHeader(stamp map[string]any) string {
	var line bytes.Buffer
	fmt.Fprintf(&line, "// GSpec web runtime %v", stamp["version"])
	if commit, ok := stamp["commit"].(string); ok && commit != "" {
		fmt.Fprintf(&line, " (commit %s", commit)
		if modified, _ := stamp["modified"].(bool); modified {
			line.WriteString(", modified")
		}
		line.WriteString(")")
	}
	line.WriteString(". Copied by GSpec; regenerate it rather than editing.\n")
	return line.String()
}

// takeWebTarget removes the "web" and "webRuntime" fields from a batch job, which the CLI
// handles after the export, and resolves the folder against the jobs file's folder.
func takeWebTarget(raw json.RawMessage, base string) (json.RawMessage, string, bool, error) {
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(raw, &fields); err != nil || fields == nil {
		return raw, "", false, nil
	}
	value, ok := fields["web"]
	runtimeValue, hasRuntime := fields["webRuntime"]
	if !ok && !hasRuntime {
		return raw, "", false, nil
	}
	var folder string
	if err := json.Unmarshal(value, &folder); err != nil || strings.TrimSpace(folder) == "" {
		return nil, "", false, errors.New(`web needs a folder for the web catalog, such as "../public/fx"`)
	}
	withRuntime := true
	if hasRuntime {
		if err := json.Unmarshal(runtimeValue, &withRuntime); err != nil || string(runtimeValue) == "null" {
			return nil, "", false, errors.New("webRuntime must be a boolean")
		}
	}
	if !filepath.IsAbs(folder) {
		folder = filepath.Join(base, filepath.FromSlash(folder))
	}
	delete(fields, "web")
	delete(fields, "webRuntime")
	encoded, err := json.Marshal(fields)
	return encoded, folder, withRuntime, err
}

// buildJobWebCatalog turns a finished job's level manifest or archives into its web folder.
func buildJobWebCatalog(job batchJob, result batchResult, log io.Writer) error {
	var inputs []string
	add := func(item batchResult) {
		if strings.HasSuffix(item.Path, ".levels.json") || strings.HasSuffix(item.Path, ".zip") {
			inputs = append(inputs, item.Path)
		}
	}
	add(result)
	if !strings.HasSuffix(result.Path, ".levels.json") {
		for _, item := range result.Out {
			add(item)
		}
	}
	if len(inputs) == 0 {
		return errors.New("the job wrote no archive or level manifest")
	}
	return buildWebCatalog(job.web, inputs, job.webRuntime, log)
}
