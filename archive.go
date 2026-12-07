package main

import (
	"archive/zip"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"image/png"
	"io"
	"io/fs"
	"math"
	"os"
	"path"
	"strings"
)

type archiveReport struct {
	Files       int    `json:"files"`
	Bytes       uint64 `json:"bytes"`
	Frames      int    `json:"frames"`
	Fingerprint string `json:"fingerprint,omitempty"`
	Checksums   bool   `json:"checksums,omitempty"`
}

func checkArchive(archive *zip.Reader, requireAssets bool) (archiveReport, error) {
	report := archiveReport{Files: len(archive.File)}
	if report.Files == 0 || report.Files > 12000 {
		return report, errors.New("unexpected archive entry count")
	}
	entries := make(map[string]*zip.File, report.Files)
	caseNames := make(map[string]string, report.Files)
	var checksums map[string]string
	for _, entry := range archive.File {
		if entry.Name == "gspec-contents.json" {
			checksums = make(map[string]string, report.Files-1)
			break
		}
	}
	for _, entry := range archive.File {
		if !fs.ValidPath(entry.Name) || entry.Name == "." || strings.ContainsAny(entry.Name, "\\:") || entries[entry.Name] != nil || entry.Mode()&fs.ModeType != 0 {
			return report, fmt.Errorf("invalid archive entry %q", entry.Name)
		}
		folded := strings.ToLower(entry.Name)
		if previous, exists := caseNames[folded]; exists {
			return report, fmt.Errorf("archive filenames conflict by case: %q and %q", previous, entry.Name)
		}
		caseNames[folded] = entry.Name
		if entry.UncompressedSize64 > maxOutputSize-report.Bytes {
			return report, errors.New("archive expands beyond the supported size")
		}
		reader, err := entry.Open()
		if err != nil {
			return report, err
		}
		var n int64
		var readErr error
		contents := io.LimitReader(reader, int64(entry.UncompressedSize64)+1)
		if checksums != nil && entry.Name != "gspec-contents.json" {
			hash := sha256.New()
			n, readErr = io.Copy(hash, contents)
			checksums[entry.Name] = hex.EncodeToString(hash.Sum(nil))
		} else {
			n, readErr = io.Copy(io.Discard, contents)
		}
		closeErr := reader.Close()
		if err := errors.Join(readErr, closeErr); err != nil || uint64(n) != entry.UncompressedSize64 {
			return report, fmt.Errorf("invalid content or CRC for %q", entry.Name)
		}
		entries[entry.Name] = entry
		report.Bytes += entry.UncompressedSize64
	}
	readJSON := func(name string, value any) error {
		entry := entries[name]
		if entry == nil || entry.UncompressedSize64 > 24<<20 {
			return fmt.Errorf("missing or oversized manifest %q", name)
		}
		reader, err := entry.Open()
		if err != nil {
			return err
		}
		defer reader.Close()
		decoder := json.NewDecoder(reader)
		if err := decoder.Decode(value); err != nil {
			return err
		}
		if err := decoder.Decode(new(any)); !errors.Is(err, io.EOF) {
			return fmt.Errorf("extra data in manifest %q", name)
		}
		return nil
	}
	if entries["gspec-build.json"] != nil {
		var metadata struct{ Fingerprint string }
		if err := readJSON("gspec-build.json", &metadata); err != nil {
			return report, err
		}
		report.Fingerprint = metadata.Fingerprint
		digest, err := hex.DecodeString(report.Fingerprint)
		if err != nil || len(digest) != sha256.Size {
			return report, errors.New("invalid build fingerprint")
		}
	}
	if checksums != nil {
		var inventory struct {
			Version  int
			Contents []struct {
				Name   string
				Size   uint64
				SHA256 string
			}
		}
		if err := readJSON("gspec-contents.json", &inventory); err != nil {
			return report, err
		}
		if inventory.Version != 1 || len(inventory.Contents) != len(checksums) {
			return report, errors.New("invalid archive checksum inventory")
		}
		for _, item := range inventory.Contents {
			checksum, found := checksums[item.Name]
			if !found || checksum != item.SHA256 || entries[item.Name].UncompressedSize64 != item.Size {
				return report, fmt.Errorf("archive checksum mismatch for %q", item.Name)
			}
			delete(checksums, item.Name)
		}
		report.Checksums = true
	}
	if !requireAssets {
		return report, nil
	}
	if entries["gspec.gamemaker.json"] != nil {
		var index gameMakerIndex
		if err := readJSON("gspec.gamemaker.json", &index); err != nil {
			return report, err
		}
		var err error
		report.Frames, err = validateGameMakerIndex(index, entries)
		return report, err
	}
	if err := verifyProductReferences(entries, readJSON); err != nil {
		return report, err
	}
	assets := 0
	for name := range entries {
		if strings.HasSuffix(name, ".pack.json") {
			var pack struct {
				Version   int
				Kind      string
				Inventory []struct{ Files []string }
				Images    map[string]struct {
					File, Descriptor, Kind string
					Width, Height          int
					Animation              *struct{ Frames string }
					Auxiliary              map[string]string
				}
				Assets map[string]struct {
					Payload struct {
						SpriteFiles map[string][]string
						AudioFiles  map[string]string
					}
				}
			}
			if err := readJSON(name, &pack); err != nil {
				return report, err
			}
			if pack.Version != 1 || pack.Kind != "gspec-pack" || len(pack.Inventory) == 0 {
				return report, errors.New("invalid pack manifest")
			}
			for _, item := range pack.Inventory {
				for _, file := range item.Files {
					if entries[file] == nil {
						return report, fmt.Errorf("pack output is missing: %q", file)
					}
				}
			}
			for _, asset := range pack.Assets {
				for _, pages := range asset.Payload.SpriteFiles {
					for _, file := range pages {
						if entries[file] == nil {
							return report, fmt.Errorf("pack sprite is missing: %q", file)
						}
					}
				}
				for _, file := range asset.Payload.AudioFiles {
					if entries[file] == nil {
						return report, fmt.Errorf("pack sample is missing: %q", file)
					}
				}
			}
			for _, asset := range pack.Images {
				entry := entries[asset.File]
				if entry == nil || !strings.HasSuffix(asset.File, ".png") || !strings.HasSuffix(asset.Descriptor, ".image.json") ||
					(asset.Kind != "texture" && asset.Kind != "sprite" && asset.Kind != "palette" && asset.Kind != "mask") || asset.Width < 1 || asset.Width > 512 || asset.Height < 1 || asset.Height > 512 {
					return report, fmt.Errorf("invalid generated image %q", asset.File)
				}
				var descriptor struct {
					Version, Width, Height int
					File, Kind             string
					Animation              *struct{ Frames string }
					Auxiliary              map[string]string
				}
				if err := readJSON(asset.Descriptor, &descriptor); err != nil {
					return report, err
				}
				if descriptor.Version != 1 || descriptor.Width != asset.Width || descriptor.Height != asset.Height || descriptor.Kind != asset.Kind ||
					path.Base(descriptor.File) != descriptor.File || path.Join(path.Dir(asset.Descriptor), descriptor.File) != asset.File {
					return report, fmt.Errorf("generated image descriptor differs from manifest: %q", asset.Descriptor)
				}
				if asset.Animation != nil || descriptor.Animation != nil {
					if asset.Kind != "texture" || asset.Animation == nil || descriptor.Animation == nil ||
						asset.Animation.Frames != descriptor.Animation.Frames || !fs.ValidPath(asset.Animation.Frames) ||
						!strings.HasSuffix(asset.Animation.Frames, ".frames.json") ||
						entries[path.Join(path.Dir(asset.Descriptor), asset.Animation.Frames)] == nil {
						return report, fmt.Errorf("invalid texture flipbook for %q", asset.Descriptor)
					}
				}
				if len(asset.Auxiliary) != len(descriptor.Auxiliary) {
					return report, fmt.Errorf("generated image mask list differs for %q", asset.Descriptor)
				}
				for role, file := range asset.Auxiliary {
					if asset.Kind != "sprite" || (role != "emission" && role != "silhouette") || !fs.ValidPath(file) ||
						!strings.HasSuffix(file, ".png") || descriptor.Auxiliary[role] != file ||
						entries[path.Join(path.Dir(asset.Descriptor), file)] == nil {
						return report, fmt.Errorf("invalid auxiliary mask for %q", asset.Descriptor)
					}
				}
				reader, err := entry.Open()
				if err != nil {
					return report, err
				}
				dimensions, err := png.DecodeConfig(reader)
				reader.Close()
				if err != nil || dimensions.Width != asset.Width || dimensions.Height != asset.Height {
					return report, fmt.Errorf("PNG dimensions differ from manifest for %q", asset.File)
				}
			}
			assets++
		}
		if strings.HasSuffix(name, ".wav") {
			reader, err := entries[name].Open()
			if err != nil {
				return report, err
			}
			var header [12]byte
			_, readErr := io.ReadFull(reader, header[:])
			reader.Close()
			if readErr != nil || string(header[0:4]) != "RIFF" || string(header[8:12]) != "WAVE" ||
				uint64(binary.LittleEndian.Uint32(header[4:8]))+8 != entries[name].UncompressedSize64 {
				return report, fmt.Errorf("invalid WAV %q", name)
			}
			assets++
		}
		if strings.HasSuffix(name, ".atlas.json") {
			if err := verifySpriteAtlas(name, entries, readJSON, &report); err != nil {
				return report, err
			}
			assets++
		}
		if !strings.HasSuffix(name, ".frames.json") {
			continue
		}
		var manifest struct {
			Version int
			Width   int
			Height  int
			Audio   string
			Pages   []struct {
				File          string
				Width, Height int
			}
			Frames []struct {
				File                string
				X, Y, Width, Height int
				OffsetX, OffsetY    int
				TimeMs, DurationMs  float64
			}
		}
		if err := readJSON(name, &manifest); err != nil {
			return report, err
		}
		if (manifest.Version != 1 && manifest.Version != 2) || len(manifest.Frames) == 0 || len(manifest.Frames) > 5000 ||
			manifest.Width < 1 || manifest.Width > 2048 || manifest.Height < 1 || manifest.Height > 2048 {
			return report, fmt.Errorf("invalid frame manifest %q", name)
		}
		pages := make(map[string][2]int, len(manifest.Pages))
		for _, page := range manifest.Pages {
			file := path.Join(path.Dir(name), page.File)
			if pages[page.File] != [2]int{} || entries[file] == nil || path.Base(page.File) != page.File || !strings.HasSuffix(page.File, ".png") ||
				page.Width < 1 || page.Height < 1 || page.Width > 4096 || page.Height > 4096 {
				return report, fmt.Errorf("invalid atlas page %q", page.File)
			}
			reader, err := entries[file].Open()
			if err != nil {
				return report, err
			}
			dimensions, err := png.DecodeConfig(reader)
			reader.Close()
			if err != nil || dimensions.Width != page.Width || dimensions.Height != page.Height {
				return report, fmt.Errorf("PNG dimensions differ from manifest for %q", page.File)
			}
			pages[page.File] = [2]int{page.Width, page.Height}
		}
		end := 0.0
		for _, frame := range manifest.Frames {
			dimensions := pages[frame.File]
			if frame.X < 0 || frame.Y < 0 || frame.Width <= 0 || frame.Height <= 0 || frame.Width > manifest.Width || frame.Height > manifest.Height ||
				frame.X > dimensions[0]-frame.Width || frame.Y > dimensions[1]-frame.Height || frame.OffsetX < 0 || frame.OffsetY < 0 ||
				frame.OffsetX > manifest.Width-frame.Width || frame.OffsetY > manifest.Height-frame.Height ||
				frame.DurationMs <= 0 || math.Abs(frame.TimeMs-end) > 0.003 {
				return report, fmt.Errorf("invalid frame in %q", name)
			}
			end = frame.TimeMs + frame.DurationMs
		}
		if manifest.Audio != "" && (entries[path.Join(path.Dir(name), manifest.Audio)] == nil ||
			path.Base(manifest.Audio) != manifest.Audio || !strings.HasSuffix(manifest.Audio, ".wav")) {
			return report, errors.New("manifest audio is missing")
		}
		report.Frames += len(manifest.Frames)
		assets++
	}
	if assets == 0 {
		return report, errors.New("archive has no frame manifest or master WAV")
	}
	return report, nil
}

func verifyArchive(name string, output io.Writer) error {
	file, err := os.Open(name)
	if err != nil {
		return err
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil {
		return err
	}
	if info.Size() > packSetLimit {
		return errors.New("archive exceeds the supported size")
	}
	archive, err := zip.NewReader(file, info.Size())
	if err != nil {
		return err
	}
	for _, entry := range archive.File {
		if entry.Name == "gspec-packset.json" {
			_, _, report, err := readPackSet(archive)
			if err != nil {
				return err
			}
			return json.NewEncoder(output).Encode(report)
		}
	}
	if info.Size() > maxOutputSize {
		return errors.New("archive exceeds the supported size")
	}
	report, err := checkArchive(archive, true)
	if err != nil {
		return err
	}
	return json.NewEncoder(output).Encode(report)
}
