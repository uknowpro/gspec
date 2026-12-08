package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"image/png"
	"io"
	"net/http"
	"path/filepath"
	"strconv"
)

const checkpointLimit = 20 << 20

func (p *project) frameCheckpoint(w http.ResponseWriter, r *http.Request) {
	key := r.URL.Query().Get("build")
	index, err := strconv.Atoi(r.URL.Query().Get("frame"))
	if _, bad := hex.DecodeString(key); len(key) != 64 || bad != nil || err != nil || index < 0 || index >= 5000 {
		http.Error(w, "Invalid frame checkpoint key", http.StatusBadRequest)
		return
	}
	name := filepath.Join(".gspec", "frames", key, fmt.Sprintf("%04d.frame", index))
	if r.Method == http.MethodGet {
		f, err := p.root.Open(name)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		defer f.Close()
		data, err := io.ReadAll(io.LimitReader(f, checkpointLimit+sha256.Size+1))
		if err != nil || len(data) <= sha256.Size || len(data) > checkpointLimit+sha256.Size {
			http.NotFound(w, r)
			return
		}
		body := data[sha256.Size:]
		digest := sha256.Sum256(body)
		if !bytes.Equal(digest[:], data[:sha256.Size]) {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "image/png")
		w.Write(body)
		return
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, checkpointLimit))
	if err != nil {
		http.Error(w, "Invalid frame size", http.StatusRequestEntityTooLarge)
		return
	}
	config, err := png.DecodeConfig(bytes.NewReader(body))
	if err != nil || config.Width < 1 || config.Height < 1 || config.Width > 2048 || config.Height > 2048 {
		http.Error(w, "Expected a 1–2048 pixel PNG", http.StatusUnprocessableEntity)
		return
	}
	if _, err := png.Decode(bytes.NewReader(body)); err != nil {
		http.Error(w, "Could not decode the PNG", http.StatusUnprocessableEntity)
		return
	}
	digest := sha256.Sum256(body)
	p.mu.Lock()
	err = p.replace(name, append(digest[:], body...))
	p.mu.Unlock()
	if err != nil {
		http.Error(w, "Could not store the frame checkpoint", http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
