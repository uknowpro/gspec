package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"image/png"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

func checkSpriteTool(binary string) error {
	if !filepath.IsAbs(binary) || (runtime.GOOS == "windows" && !strings.EqualFold(filepath.Ext(binary), ".exe")) {
		return errors.New("sprite-gen needs an absolute executable path")
	}
	info, err := os.Stat(binary)
	if err != nil || !info.Mode().IsRegular() || (runtime.GOOS != "windows" && info.Mode().Perm()&0o111 == 0) {
		return errors.New("sprite-gen executable was not found or is not executable")
	}
	return nil
}

type spriteToolRequest struct {
	Mode, Provider, Prompt string
	Image                  []byte
}

func spriteToolArgs(req spriteToolRequest) ([]string, error) {
	switch req.Mode {
	case "cutout":
		if !validToolImage(req.Image) {
			return nil, errors.New("select a valid PNG reference")
		}
		return []string{"cutout", "reference.png", "--out", "result.png"}, nil
	case "generate":
		switch req.Provider {
		case "codex", "openai", "grok", "higgsfield":
		default:
			return nil, errors.New("choose a sprite-gen provider")
		}
		if len(req.Prompt) > 4096 || strings.TrimSpace(req.Prompt) == "" {
			return nil, errors.New("a prompt of up to 4096 bytes is required")
		}
		args := []string{"gen", "--provider", req.Provider, "--prompt-file", "prompt.txt", "--out", "result.png", "--transparent"}
		if len(req.Image) > 0 {
			if !validToolImage(req.Image) {
				return nil, errors.New("select a valid PNG reference")
			}
			args = append(args, "--ref", "reference.png")
		}
		return args, nil
	default:
		return nil, errors.New("unsupported sprite-gen operation")
	}
}

func validToolImage(data []byte) bool {
	config, err := png.DecodeConfig(bytes.NewReader(data))
	return err == nil && config.Width > 0 && config.Height > 0 && config.Width <= 8192 && config.Height <= 8192 &&
		int64(config.Width)*int64(config.Height) <= maxSpritePixels
}

func (p *project) spriteTool(w http.ResponseWriter, r *http.Request) {
	if p.spriteGen == "" {
		http.NotFound(w, r)
		return
	}
	if r.Method == http.MethodGet {
		w.Header().Set("Content-Type", "application/json")
		w.Write([]byte(`{"enabled":true}`))
		return
	}
	var req spriteToolRequest
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxSpriteSize))
	if err != nil || json.Unmarshal(body, &req) != nil {
		http.Error(w, "Invalid sprite-gen request", http.StatusBadRequest)
		return
	}
	args, err := spriteToolArgs(req)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	if !p.toolMu.TryLock() {
		http.Error(w, "sprite-gen is busy", http.StatusConflict)
		return
	}
	defer p.toolMu.Unlock()
	folder, err := os.MkdirTemp("", "gspec-sprite-gen-")
	if err != nil {
		http.Error(w, "Could not prepare a sprite-gen job", http.StatusInternalServerError)
		return
	}
	defer os.RemoveAll(folder)
	if len(req.Image) > 0 {
		err = os.WriteFile(filepath.Join(folder, "reference.png"), req.Image, 0o600)
	}
	if err == nil && req.Mode == "generate" {
		err = os.WriteFile(filepath.Join(folder, "prompt.txt"), []byte(req.Prompt), 0o600)
	}
	if err != nil {
		http.Error(w, "Could not prepare sprite-gen inputs", http.StatusInternalServerError)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Minute)
	defer cancel()
	cmd := exec.CommandContext(ctx, p.spriteGen, args...)
	cmd.Dir = folder
	if err := cmd.Run(); err != nil {
		if errors.Is(ctx.Err(), context.DeadlineExceeded) {
			http.Error(w, "sprite-gen timed out", http.StatusGatewayTimeout)
		} else {
			http.Error(w, "sprite-gen failed. Check the configured program and provider.", http.StatusUnprocessableEntity)
		}
		return
	}
	result := filepath.Join(folder, "result.png")
	info, err := os.Stat(result)
	if err != nil || !info.Mode().IsRegular() || info.Size() > maxSpriteSize {
		http.Error(w, "sprite-gen did not produce a supported PNG", http.StatusUnprocessableEntity)
		return
	}
	data, err := os.ReadFile(result)
	if err != nil || !validToolImage(data) {
		http.Error(w, "sprite-gen did not produce a supported PNG", http.StatusUnprocessableEntity)
		return
	}
	w.Header().Set("Content-Type", "image/png")
	w.Write(data)
}
