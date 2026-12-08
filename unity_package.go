package main

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net"
	"net/http"
	"path"
	"regexp"
	"sort"
	"strings"
)

const (
	unityPackageCompressed = 64 << 20
	unityPackageExpanded   = 256 << 20
	unityPackageEntries    = 80_000
	unityImageBudget       = 23 << 20
)

var unityPackageEntry = regexp.MustCompile(`^([0-9a-fA-F]{32})/(pathname|asset|asset\.meta)$`)

type unityPackageIndex struct {
	names map[string]string
	meta  map[string][]byte
}

func walkUnityPackage(data []byte, visit func(guid, member string, size int64, content io.Reader) error) error {
	if len(data) == 0 || len(data) > unityPackageCompressed {
		return errors.New("Select a .unitypackage under 64 MiB")
	}
	gzipReader, err := gzip.NewReader(bytes.NewReader(data))
	if err != nil {
		return fmt.Errorf("read Unity package gzip: %w", err)
	}
	defer gzipReader.Close()
	expanded := &io.LimitedReader{R: gzipReader, N: unityPackageExpanded + 1}
	reader := tar.NewReader(expanded)
	seen := make(map[string]bool)
	for count := 0; ; count++ {
		header, err := reader.Next()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return fmt.Errorf("read Unity package archive: %w", err)
		}
		if count >= unityPackageEntries {
			return errors.New("Unity package has too many archive entries")
		}
		if header.Typeflag == tar.TypeDir && (header.Name == "." || header.Name == "./") {
			continue
		}
		name := strings.TrimSuffix(strings.TrimPrefix(header.Name, "./"), "/")
		if !fs.ValidPath(name) || strings.ContainsAny(name, "\\:") {
			return fmt.Errorf("invalid archive path: %q", header.Name)
		}
		parts := unityPackageEntry.FindStringSubmatch(name)
		if len(parts) == 0 {
			continue
		}
		if header.Typeflag != tar.TypeReg && header.Typeflag != tar.TypeRegA {
			return fmt.Errorf("unsupported archive entry type: %q", name)
		}
		guid := strings.ToLower(parts[1])
		key := guid + "/" + parts[2]
		if seen[key] {
			return fmt.Errorf("duplicate Unity package entry: %s", key)
		}
		seen[key] = true
		if err := visit(guid, parts[2], header.Size, reader); err != nil {
			return err
		}
	}
	if _, err := io.Copy(io.Discard, expanded); err != nil {
		return fmt.Errorf("verify Unity package compression: %w", err)
	}
	if expanded.N <= 0 {
		return errors.New("Unity package exceeds the archive expansion limit")
	}
	return nil
}

func indexUnityPackage(data []byte) (unityPackageIndex, error) {
	index := unityPackageIndex{names: make(map[string]string), meta: make(map[string][]byte)}
	seen := make(map[string]bool)
	var metadataBytes int64
	err := walkUnityPackage(data, func(guid, member string, size int64, content io.Reader) error {
		switch member {
		case "pathname":
			if size > 4096 {
				return errors.New("Unity package asset path is too long")
			}
			value, err := io.ReadAll(content)
			if err != nil {
				return err
			}
			line, _, _ := strings.Cut(strings.TrimRight(string(value), "\x00"), "\n")
			name := strings.TrimSpace(line)
			if !fs.ValidPath(name) || strings.ContainsAny(name, "\\:") {
				return fmt.Errorf("invalid Unity asset path: %q", name)
			}
			if !strings.HasPrefix(name, "Assets/") {
				return nil
			}
			key := strings.ToLower(name)
			if seen[key] {
				return fmt.Errorf("duplicate Unity asset path: %s", name)
			}
			seen[key] = true
			index.names[guid] = name
		case "asset.meta":
			if size > 256<<10 {
				return nil
			}
			metadataBytes += size
			if metadataBytes > 32<<20 {
				return errors.New("Unity package exceeds the metadata size limit")
			}
			value, err := io.ReadAll(content)
			if err != nil {
				return err
			}
			index.meta[guid] = value
		}
		return nil
	})
	return index, err
}

func readUnityPackageAssets(data []byte, index unityPackageIndex, requested []string) (map[string][]byte, error) {
	values := make(map[string][]byte)
	selected := make(map[string]bool)
	for _, name := range requested {
		if !fs.ValidPath(name) || !strings.HasPrefix(name, "Assets/") || !strings.EqualFold(path.Ext(name), ".png") {
			return nil, fmt.Errorf("select a packaged PNG under Assets: %q", name)
		}
		selected[name] = true
	}
	var readBytes int64
	err := walkUnityPackage(data, func(guid, member string, size int64, content io.Reader) error {
		name := index.names[guid]
		if member != "asset" || name == "" {
			return nil
		}
		if len(selected) > 0 {
			if !selected[name] {
				return nil
			}
			if size < 1 || readBytes+size > unityImageBudget {
				return errors.New("Selected Unity textures must fit within 23 MiB")
			}
		} else {
			switch strings.ToLower(path.Ext(name)) {
			case ".png":
				size = min(size, 64<<10)
			case ".anim", ".prefab", ".mat", ".asset", ".spriteatlas", ".spriteatlasv2":
				size = min(size, 2<<20)
			default:
				return nil
			}
			if readBytes+size > 64<<20 {
				return errors.New("Unity package inventory exceeds the metadata budget")
			}
		}
		value, err := io.ReadAll(io.LimitReader(content, size))
		if err != nil {
			return err
		}
		readBytes += int64(len(value))
		values[name] = value
		return nil
	})
	if err != nil {
		return nil, err
	}
	for _, name := range requested {
		if _, ok := values[name]; !ok {
			return nil, fmt.Errorf("missing packaged Unity texture: %s", name)
		}
	}
	return values, nil
}

func inspectUnityPackage(data []byte, index unityPackageIndex, selected string) (unityInventory, error) {
	values, err := readUnityPackageAssets(data, index, nil)
	if err != nil {
		return unityInventory{}, err
	}
	names := make([]string, 0, len(index.names))
	for guid, name := range index.names {
		names = append(names, name)
		if meta := index.meta[guid]; meta != nil {
			values[name+".meta"] = meta
		}
	}
	sort.Strings(names)
	return inspectUnityInputs(names, selected, func(name string) (io.ReadCloser, error) {
		value, ok := values[name]
		if !ok {
			return nil, fs.ErrNotExist
		}
		return io.NopCloser(bytes.NewReader(value)), nil
	})
}

func serveUnityPackage(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		w.Header().Set("Allow", http.MethodPost)
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	host, _, err := net.SplitHostPort(r.Host)
	if err != nil || (host != "127.0.0.1" && host != "localhost" && host != "::1") {
		http.Error(w, "Use the local GSpec viewer", http.StatusForbidden)
		return
	}
	if origin := r.Header.Get("Origin"); origin != "" && origin != "http://"+r.Host {
		http.Error(w, "Unsupported request origin", http.StatusForbidden)
		return
	}
	if r.Header.Get("Content-Type") != "application/octet-stream" {
		http.Error(w, "Select a .unitypackage file", http.StatusUnsupportedMediaType)
		return
	}
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, unityPackageCompressed))
	if err != nil {
		http.Error(w, "Select a .unitypackage under 64 MiB", http.StatusRequestEntityTooLarge)
		return
	}
	index, err := indexUnityPackage(data)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	selected := r.URL.Query()["image"]
	if len(selected) > 64 {
		http.Error(w, "Select up to 64 packaged PNGs", http.StatusBadRequest)
		return
	}
	var result any
	if len(selected) > 0 {
		result, err = readUnityPackageAssets(data, index, selected)
	} else {
		result, err = inspectUnityPackage(data, index, "")
	}
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(result)
}
