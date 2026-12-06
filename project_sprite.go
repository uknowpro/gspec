package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"image/png"
	"io"
	"io/fs"
	"net/http"
	"path"
	"path/filepath"
	"strings"
)

const maxSpriteSize = 32 << 20
const maxSpritePixels = 32_000_000

func (p *project) readImage(w http.ResponseWriter, r *http.Request) {
	name, err := projectPath(r.URL.Query().Get("path"))
	if err != nil || !strings.EqualFold(filepath.Ext(name), ".png") {
		http.Error(w, "Expected a project-relative PNG path", http.StatusBadRequest)
		return
	}
	file, err := p.root.Open(name)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil || !info.Mode().IsRegular() || info.Size() > maxSpriteSize {
		http.Error(w, "Could not read the PNG asset", http.StatusBadRequest)
		return
	}
	config, err := png.DecodeConfig(file)
	if err != nil || config.Width < 1 || config.Height < 1 || config.Width > 4096 || config.Height > 4096 {
		http.Error(w, "Expected a PNG up to 4096 pixels per side", http.StatusUnprocessableEntity)
		return
	}
	if _, err := file.Seek(0, io.SeekStart); err != nil {
		http.Error(w, "Could not seek in the PNG asset", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "image/png")
	http.ServeContent(w, r, filepath.Base(name), info.ModTime(), file)
}

func validSpritePackage(data []byte) bool {
	var asset struct {
		Version int `json:"version"`
		Clip    struct {
			Version int                           `json:"version"`
			Pages   []struct{ Width, Height int } `json:"pages"`
		} `json:"clip"`
		Images [][]byte `json:"images"`
	}
	if json.Unmarshal(data, &asset) != nil || asset.Version != 1 || asset.Clip.Version != 1 ||
		len(asset.Images) == 0 || len(asset.Images) > 64 || len(asset.Images) != len(asset.Clip.Pages) {
		return false
	}
	var pixels int64
	for i, image := range asset.Images {
		config, err := png.DecodeConfig(bytes.NewReader(image))
		page := asset.Clip.Pages[i]
		if err != nil || config.Width != page.Width || config.Height != page.Height ||
			config.Width < 1 || config.Height < 1 || config.Width > 8192 || config.Height > 8192 {
			return false
		}
		pixels += int64(config.Width) * int64(config.Height)
		if pixels > maxSpritePixels {
			return false
		}
	}
	return true
}

func (p *project) sprite(w http.ResponseWriter, r *http.Request) {
	id := r.URL.Query().Get("path")
	name, err := projectPath(id)
	if err != nil || path.Dir(id) != "sprites" || !strings.HasSuffix(id, ".sprite.json") {
		http.Error(w, "Expected sprites/<name>.sprite.json", http.StatusBadRequest)
		return
	}
	if r.Method == http.MethodGet {
		info, err := p.root.Stat(name)
		if err != nil || !info.Mode().IsRegular() || info.Size() > maxSpriteSize {
			http.NotFound(w, r)
			return
		}
		data, err := p.root.ReadFile(name)
		if err != nil || len(data) > maxSpriteSize {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("ETag", revision(data))
		w.Write(data)
		return
	}

	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxSpriteSize))
	if err != nil {
		http.Error(w, "Sprite package exceeds the supported size", http.StatusRequestEntityTooLarge)
		return
	}
	if !validSpritePackage(data) {
		http.Error(w, "Expected a sprite package with matching PNG pages", http.StatusBadRequest)
		return
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	current, err := p.root.Stat(name)
	if errors.Is(err, fs.ErrNotExist) && r.Header.Get("If-None-Match") == "*" {
		// The caller asked to create a new package.
	} else if err != nil || !current.Mode().IsRegular() || current.Size() > maxSpriteSize {
		http.Error(w, "The sprite package is unavailable", http.StatusPreconditionFailed)
		return
	} else {
		before, readErr := p.root.ReadFile(name)
		if readErr != nil || r.Header.Get("If-Match") != revision(before) {
			http.Error(w, "The sprite package changed. Reopen it or use a new name.", http.StatusPreconditionFailed)
			return
		}
	}
	if err := p.replace(name, data); err != nil {
		http.Error(w, "Could not write the sprite package", http.StatusInternalServerError)
		return
	}
	w.Header().Set("ETag", revision(data))
	w.WriteHeader(http.StatusNoContent)
}
