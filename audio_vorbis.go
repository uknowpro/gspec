package main

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"strings"
	"sync"
	"time"
)

const maxVorbisInput = 24 << 20

type vorbisEncoder struct {
	path     string
	identity string
}

func findVorbisEncoder() vorbisEncoder {
	configured := os.Getenv("GSPEC_FFMPEG")
	if configured == "" {
		configured = "ffmpeg"
	}
	path, err := exec.LookPath(configured)
	if err != nil {
		return vorbisEncoder{}
	}
	ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
	defer cancel()
	output, err := quietAudioCommand(ctx, path, "-encoders").Output()
	if err != nil || !bytes.Contains(output, []byte(" libvorbis ")) {
		return vorbisEncoder{}
	}
	version, err := quietAudioCommand(ctx, path, "-version").Output()
	if err != nil {
		return vorbisEncoder{}
	}
	return vorbisEncoder{path: path, identity: strings.TrimSpace(strings.SplitN(string(version), "\n", 2)[0])}
}

func vorbisHandler() http.Handler {
	encoder := sync.OnceValue(findVorbisEncoder)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		host, _, err := net.SplitHostPort(r.Host)
		origin := r.Header.Get("Origin")
		if err != nil || host != "127.0.0.1" || origin != "" && origin != "http://"+r.Host {
			http.Error(w, "Expected a request from the local editor", http.StatusForbidden)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		switch r.Method {
		case http.MethodGet:
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(struct {
				Encoder string `json:"encoder,omitempty"`
			}{Encoder: encoder().identity})
		case http.MethodPost:
			if r.Header.Get("Content-Type") != "audio/wav" || r.Header.Get("X-GSpec-Audio") != "vorbis" {
				http.Error(w, "Expected a WAV from the editor", http.StatusUnsupportedMediaType)
				return
			}
			tool := encoder()
			if tool.path == "" {
				http.Error(w, "Ogg export needs FFmpeg with libvorbis on PATH or in GSPEC_FFMPEG", http.StatusServiceUnavailable)
				return
			}
			input, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxVorbisInput))
			if err != nil {
				http.Error(w, "WAV is too large for Ogg export", http.StatusRequestEntityTooLarge)
				return
			}
			if len(input) < 44 || string(input[:4]) != "RIFF" || string(input[8:12]) != "WAVE" {
				http.Error(w, "Invalid WAV header", http.StatusBadRequest)
				return
			}
			ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
			defer cancel()
			cmd := quietAudioCommand(ctx, tool.path, "-nostdin", "-hide_banner", "-loglevel", "error", "-protocol_whitelist", "pipe",
				"-f", "wav", "-i", "pipe:0", "-map", "0:a:0", "-map_metadata", "-1", "-threads", "1", "-c:a", "libvorbis",
				"-q:a", "5", "-fflags", "+bitexact", "-flags:a", "+bitexact", "-f", "ogg", "pipe:1")
			cmd.Stdin = bytes.NewReader(input)
			output, err := cmd.Output()
			if err != nil || !bytes.HasPrefix(output, []byte("OggS")) {
				http.Error(w, "FFmpeg could not encode Ogg Vorbis", http.StatusUnprocessableEntity)
				return
			}
			w.Header().Set("Content-Type", "audio/ogg")
			_, _ = w.Write(output)
		default:
			w.Header().Set("Allow", "GET, POST")
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		}
	})
}
