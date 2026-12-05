package main

import (
	"bytes"
	"io"
	"net/http"
	"net/http/httptest"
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
		"/":                     "text/html",
		"/styles.css":           "text/css",
		"/app.mjs":              "text/javascript",
		"/thunder_domain.gspec": "text/plain",
		"/ground_impact.gspec":  "text/plain",
		"/violet_rift.gspec":    "text/plain",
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

func TestEditorRejectsMissingFilesAndWrites(t *testing.T) {
	handler := editorHandler()
	for _, request := range []struct {
		method, path string
		status       int
	}{
		{http.MethodGet, "/.git/config", http.StatusNotFound},
		{http.MethodGet, "/server.mjs", http.StatusNotFound},
		{http.MethodPost, "/", http.StatusMethodNotAllowed},
	} {
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, httptest.NewRequest(request.method, request.path, nil))
		if response.Code != request.status {
			t.Errorf("%s %s returned %d, want %d", request.method, request.path, response.Code, request.status)
		}
	}
}
