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
}

func checkArchive(archive *zip.Reader, requireAssets bool) (archiveReport, error) {
	report := archiveReport{Files: len(archive.File)}
	if report.Files == 0 || report.Files > 12000 {
		return report, errors.New("unexpected archive entry count")
	}
	entries := make(map[string]*zip.File, report.Files)
	for _, entry := range archive.File {
		if !fs.ValidPath(entry.Name) || entry.Name == "." || strings.ContainsAny(entry.Name, "\\:") || entries[entry.Name] != nil || entry.Mode()&fs.ModeType != 0 {
			return report, fmt.Errorf("invalid archive entry %q", entry.Name)
		}
		if entry.UncompressedSize64 > maxOutputSize-report.Bytes {
			return report, errors.New("archive expands beyond the supported size")
		}
		reader, err := entry.Open()
		if err != nil {
			return report, err
		}
		n, readErr := io.Copy(io.Discard, io.LimitReader(reader, int64(entry.UncompressedSize64)+1))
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
	if !requireAssets {
		return report, nil
	}
	assets := 0
	for name := range entries {
		if path.Base(name) == name && strings.HasSuffix(name, ".wav") {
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
			if pages[page.File] != [2]int{} || entries[page.File] == nil || !strings.HasSuffix(page.File, ".png") ||
				page.Width < 1 || page.Height < 1 || page.Width > 4096 || page.Height > 4096 {
				return report, fmt.Errorf("invalid atlas page %q", page.File)
			}
			reader, err := entries[page.File].Open()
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
		if manifest.Audio != "" && (entries[manifest.Audio] == nil || !strings.HasSuffix(manifest.Audio, ".wav")) {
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
	if info.Size() > maxOutputSize {
		return errors.New("archive exceeds the supported size")
	}
	archive, err := zip.NewReader(file, info.Size())
	if err != nil {
		return err
	}
	report, err := checkArchive(archive, true)
	if err != nil {
		return err
	}
	return json.NewEncoder(output).Encode(report)
}
