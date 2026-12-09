package main

import (
	"bytes"
	"encoding/json"
	"image"
	"image/png"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func projectFixture(t *testing.T) (string, http.Handler) {
	t.Helper()
	dir := t.TempDir()
	p, err := openProject(dir)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { p.root.Close() })
	return dir, p.handler(editorHandler())
}

func projectRequest(handler http.Handler, method, route string, data []byte, headers map[string]string) *httptest.ResponseRecorder {
	request := httptest.NewRequest(method, "http://127.0.0.1:4173"+route, bytes.NewReader(data))
	for key, value := range headers {
		request.Header.Set(key, value)
	}
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	return response
}

func TestFrameCheckpointSurvivesRestartAndRejectsCorruption(t *testing.T) {
	dir, handler := projectFixture(t)
	key := strings.Repeat("ac", 32)
	url := "/api/project/frame-checkpoint?build=" + key + "&frame=0"
	var frame bytes.Buffer
	if err := png.Encode(&frame, image.NewNRGBA(image.Rect(0, 0, 32, 16))); err != nil {
		t.Fatal(err)
	}
	if response := projectRequest(handler, http.MethodPut, url, frame.Bytes(), nil); response.Code != http.StatusNoContent {
		t.Fatalf("checkpoint write returned %d: %s", response.Code, response.Body)
	}
	reopened, err := openProject(dir)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { reopened.root.Close() })
	handler = reopened.handler(editorHandler())
	if response := projectRequest(handler, http.MethodGet, url, nil, nil); response.Code != http.StatusOK || !bytes.Equal(frame.Bytes(), response.Body.Bytes()) {
		t.Fatalf("validated PNG did not survive reopening: %d", response.Code)
	}
	if err := os.WriteFile(filepath.Join(dir, ".gspec", "frames", key, "0000.frame"), frame.Bytes(), 0o644); err != nil {
		t.Fatal(err)
	}
	if response := projectRequest(handler, http.MethodGet, url, nil, nil); response.Code != http.StatusNotFound {
		t.Fatalf("broken checkpoint returned %d", response.Code)
	}
}

func TestProjectRevisionAndListing(t *testing.T) {
	dir, handler := projectFixture(t)
	filename := "effects/번개 test.gspec"
	fileRoute := "/api/project/file?path=" + url.QueryEscape(filename)
	created := projectRequest(handler, "PUT", fileRoute, []byte("initial"), map[string]string{"If-None-Match": "*"})
	if created.Code != http.StatusNoContent {
		t.Fatalf("create returned %d: %s", created.Code, created.Body)
	}
	loaded := projectRequest(handler, "GET", fileRoute, nil, nil)
	if loaded.Code != http.StatusOK || loaded.Body.String() != "initial" || loaded.Header().Get("ETag") != created.Header().Get("ETag") {
		t.Fatalf("read returned %d: %s", loaded.Code, loaded.Body)
	}
	saved := projectRequest(handler, "PUT", fileRoute, []byte("updated"), map[string]string{"If-Match": loaded.Header().Get("ETag")})
	if saved.Code != http.StatusNoContent {
		t.Fatalf("update returned %d: %s", saved.Code, saved.Body)
	}
	fullPath := filepath.Join(dir, filepath.FromSlash(filename))
	if err := os.WriteFile(fullPath, []byte("external"), 0o644); err != nil {
		t.Fatal(err)
	}
	conflict := projectRequest(handler, "PUT", fileRoute, []byte("stale"), map[string]string{"If-Match": saved.Header().Get("ETag")})
	if conflict.Code != http.StatusPreconditionFailed {
		t.Fatalf("conflict returned %d", conflict.Code)
	}
	content, err := os.ReadFile(fullPath)
	if err != nil || string(content) != "external" {
		t.Fatalf("external version lost: %q, %v", content, err)
	}
	list := projectRequest(handler, "GET", "/api/project", nil, nil)
	var listing struct{ Files []string }
	if err := json.Unmarshal(list.Body.Bytes(), &listing); err != nil || len(listing.Files) != 1 || listing.Files[0] != filename {
		t.Fatalf("project listing returned %s: %v", list.Body, err)
	}
}

func TestProjectSourceEditsRejectStaleFilesBeforeWriting(t *testing.T) {
	dir, handler := projectFixture(t)
	for _, name := range []string{"one.gspec", "two.gspec"} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte("old"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	send := func(rev string) *httptest.ResponseRecorder {
		body, err := json.Marshal([]map[string]string{
			{"path": "one.gspec", "revision": revision([]byte("old")), "source": "first update"},
			{"path": "two.gspec", "revision": rev, "source": "second update"},
		})
		if err != nil {
			t.Fatal(err)
		}
		return projectRequest(handler, "PUT", "/api/project/source-edits", body, nil)
	}
	if result := send("stale"); result.Code != http.StatusPreconditionFailed {
		t.Fatalf("stale revision returned %d: %s", result.Code, result.Body)
	}
	if contents, err := os.ReadFile(filepath.Join(dir, "one.gspec")); err != nil || string(contents) != "old" {
		t.Fatalf("a rejected batch changed a file: %q %v", contents, err)
	}
	result := send(revision([]byte("old")))
	var revisions map[string]string
	if result.Code != http.StatusOK || json.Unmarshal(result.Body.Bytes(), &revisions) != nil || revisions["one.gspec"] != revision([]byte("first update")) || revisions["two.gspec"] != revision([]byte("second update")) {
		t.Fatalf("source edits returned %d: %s", result.Code, result.Body)
	}
	if contents, err := os.ReadFile(filepath.Join(dir, "two.gspec")); err != nil || string(contents) != "second update" {
		t.Fatalf("a valid batch did not save: %q %v", contents, err)
	}
}

func TestProjectOutputAndPathBoundaries(t *testing.T) {
	dir, handler := projectFixture(t)
	for _, filename := range []string{"../outside.gspec", "/root.gspec", "C:\\outside.gspec", ".git/config"} {
		response := projectRequest(handler, "PUT", "/api/project/file?path="+url.QueryEscape(filename), []byte("test"), map[string]string{"If-None-Match": "*"})
		if response.Code != http.StatusBadRequest {
			t.Fatalf("%q returned %d", filename, response.Code)
		}
	}
	crossOrigin := projectRequest(handler, "GET", "/api/project", nil, map[string]string{"Origin": "https://example.org"})
	if crossOrigin.Code != http.StatusForbidden {
		t.Fatalf("foreign origin returned %d", crossOrigin.Code)
	}
	output := projectRequest(handler, "PUT", "/api/project/output?path=impact.wav", []byte("wave sample"), nil)
	if output.Code != http.StatusNoContent {
		t.Fatalf("output returned %d: %s", output.Code, output.Body)
	}
	data, err := os.ReadFile(filepath.Join(dir, "gspec-output", "impact.wav"))
	if err != nil || string(data) != "wave sample" {
		t.Fatalf("unexpected output: %q, %v", data, err)
	}
	for _, manifest := range []string{"web/fireball.levels.json", "web/fireball.levels.json"} {
		if response := projectRequest(handler, "PUT", "/api/project/output?path="+manifest, []byte(`{"kind":"gspec-levels"}`), nil); response.Code != http.StatusNoContent {
			t.Fatalf("level manifest returned %d: %s", response.Code, response.Body)
		}
	}
	if data, err := os.ReadFile(filepath.Join(dir, "gspec-output", "web", "fireball.levels.json")); err != nil || string(data) != `{"kind":"gspec-levels"}` {
		t.Fatalf("unexpected level manifest: %q, %v", data, err)
	}
	if response := projectRequest(handler, "PUT", "/api/project/output?path=notes.json", []byte("{}"), nil); response.Code != http.StatusBadRequest {
		t.Fatalf("plain JSON output returned %d", response.Code)
	}
}

func TestProjectExportHistorySurvivesReopening(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "gspec.json"), []byte(`{"output":"art/generated"}`), 0o644); err != nil {
		t.Fatal(err)
	}
	project, err := openProject(dir)
	if err != nil {
		t.Fatal(err)
	}
	handler := project.handler(editorHandler())
	const historyRoute = "/api/project/export-history"
	const exportRoute = "/api/project/output?path=shots/ranger.zip"
	if response := projectRequest(handler, "GET", historyRoute, nil, nil); response.Body.String() != "[]\n" {
		t.Fatalf("empty history returned %s", response.Body)
	}
	if response := projectRequest(handler, "PUT", exportRoute, []byte("first"), nil); response.Code != http.StatusNoContent {
		t.Fatalf("write returned %d: %s", response.Code, response.Body)
	}
	if response := projectRequest(handler, "PUT", exportRoute, []byte("second"), map[string]string{"If-None-Match": "*"}); response.Code != http.StatusPreconditionFailed {
		t.Fatalf("conflicting write returned %d: %s", response.Code, response.Body)
	}
	const filename = "art/generated/shots/ranger.zip"
	if data, err := project.root.ReadFile(filename); err != nil || string(data) != "first" {
		t.Fatalf("original output was changed: %q, %v", data, err)
	}
	project.root.Close()
	reopened, err := openProject(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer reopened.root.Close()
	response := projectRequest(reopened.handler(editorHandler()), "GET", historyRoute, nil, nil)
	var entries []exportLogEntry
	if err := json.Unmarshal(response.Body.Bytes(), &entries); response.Code != http.StatusOK || err != nil || len(entries) != 2 {
		t.Fatalf("reopened history returned %d %s: %v", response.Code, response.Body, err)
	}
	if entries[0].Path != filename || entries[0].Status != "exists" || entries[1].Path != filename || entries[1].Status != "saved" || entries[0].Time.Before(entries[1].Time) {
		t.Fatalf("unexpected write history: %+v", entries)
	}
	_, other := projectFixture(t)
	if response := projectRequest(other, "GET", historyRoute, nil, nil); response.Body.String() != "[]\n" {
		t.Fatalf("another project exposed this history: %s", response.Body)
	}
}
