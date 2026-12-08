package main

import (
	"bytes"
	"io"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"path"
	"strings"
	"testing"
)

func TestReleaseVersion(t *testing.T) {
	var output bytes.Buffer
	if err := run([]string{"--version"}, &output, io.Discard); err != nil {
		t.Fatal(err)
	}
	if output.String() != "GSpec "+strings.TrimSpace(releaseVersion)+"\n" {
		t.Fatalf("unexpected version output: %q", output.String())
	}
}

func TestEditorAssets(t *testing.T) {
	files := map[string]string{
		"/":                                          "text/html",
		"/web/index.html":                            "text/html",
		"/web/styles.css":                            "text/css",
		"/web/app.mjs":                               "text/javascript",
		"/runtime/runtime.mjs":                       "text/javascript",
		"/runtime/demo-character.mjs":                "text/javascript",
		"/web/demo-characters.mjs":                   "text/javascript",
		"/examples/thunder_domain.gspec":             "text/plain",
		"/examples/courier_steps.gspec":              "text/plain",
		"/sprite-samples/storm-summoner.sprite.json": "application/json",
		"/sprite-samples/shield-knight.sprite.json":  "application/json",
		"/sprite-samples/star-ranger.sprite.json":    "application/json",
		"/sprite-samples/forest-courier.sprite.json": "application/json",
	}
	handler := editorHandler()

	for path, expectedType := range files {
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, path, nil))
		if response.Code != http.StatusOK || response.Body.Len() == 0 {
			t.Errorf("%s returned status %d and %d bytes", path, response.Code, response.Body.Len())
		}
		if contentType := response.Header().Get("Content-Type"); !strings.HasPrefix(contentType, expectedType) {
			t.Errorf("%s returned content type %q, want %q", path, contentType, expectedType)
		}
	}
}

func TestEditorKeepsLegacyURLs(t *testing.T) {
	handler := editorHandler()
	for _, pattern := range []string{"examples/*.gspec", "web/*", "runtime/*.mjs"} {
		files, err := fs.Glob(frontend, pattern)
		if err != nil {
			t.Fatal(err)
		}
		for _, file := range files {
			t.Run(path.Base(file), func(t *testing.T) {
				canonical := httptest.NewRecorder()
				handler.ServeHTTP(canonical, httptest.NewRequest(http.MethodGet, "/"+file, nil))
				legacy := httptest.NewRecorder()
				handler.ServeHTTP(legacy, httptest.NewRequest(http.MethodGet, "/"+path.Base(file), nil))
				if canonical.Code != http.StatusOK || legacy.Code != http.StatusOK {
					t.Fatalf("canonical status = %d, legacy status = %d", canonical.Code, legacy.Code)
				}
				if !bytes.Equal(canonical.Body.Bytes(), legacy.Body.Bytes()) {
					t.Error("canonical and legacy URLs returned different content")
				}
			})
		}
	}
}

func TestEditorRejectsMissingFilesAndWrites(t *testing.T) {
	handler := editorHandler()
	for _, request := range []struct {
		method, path string
		status       int
	}{
		{http.MethodGet, "/.git/config", http.StatusNotFound},
		{http.MethodGet, "/server.mjs", http.StatusNotFound},
		{http.MethodGet, "/web/runtime.mjs", http.StatusNotFound},
		{http.MethodGet, "/missing.gspec", http.StatusNotFound},
		{http.MethodGet, "/elsewhere/thunder_domain.gspec", http.StatusNotFound},
		{http.MethodPost, "/", http.StatusMethodNotAllowed},
	} {
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, httptest.NewRequest(request.method, request.path, nil))
		if response.Code != request.status {
			t.Errorf("%s %s returned %d, want %d", request.method, request.path, response.Code, request.status)
		}
	}
}
