package main

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestWatchDetectsSourceAndIgnoresOutputs(t *testing.T) {
	directory := t.TempDir()
	write := func(name, body string) {
		t.Helper()
		path := filepath.Join(directory, name)
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(body), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	write("jobs.json", `{"project":".","jobs":[{"file":"effect.gspec"}]}`)
	write("effect.gspec", "effect")
	write("gspec-output/manifest.json", "{\"output\":true}")
	first, err := batchInputs(filepath.Join(directory, "jobs.json"))
	if err != nil || len(first) != 3 {
		t.Fatalf("batchInputs = %v, %v", first, err)
	}
	write("effect.gspec", "edited effect")
	last, err := batchInputs(filepath.Join(directory, "jobs.json"))
	if err != nil || first["effect.gspec"] == last["effect.gspec"] || first["jobs.json"] != last["jobs.json"] {
		t.Fatalf("source snapshot changed incorrectly: %v / %v (%v)", first, last, err)
	}
}

func TestBatchPlanAndReportOrder(t *testing.T) {
	directory := t.TempDir()
	name := filepath.Join(directory, "jobs.json")
	data := []byte(`{"project":"game","jobs":[{"file":"effects/first.gspec"},{"file":"second.gspec"}]}`)
	if err := os.WriteFile(name, data, 0o600); err != nil {
		t.Fatal(err)
	}
	project, jobs, err := readBatchPlan(name)
	if err != nil || project != filepath.Join(directory, "game") || len(jobs) != 2 {
		t.Fatalf("readBatchPlan = %q, %v, %v", project, jobs, err)
	}
	reports := make(chan batchResult, len(jobs))
	worker := batchHandler(jobs, "test-token", reports)
	check := func(method, key, body string, expected int) *httptest.ResponseRecorder {
		t.Helper()
		result := httptest.NewRecorder()
		worker.ServeHTTP(result, httptest.NewRequest(method, "/api/batch?key="+key, strings.NewReader(body)))
		if result.Code != expected {
			t.Fatalf("%s: got %d, want %d", method, result.Code, expected)
		}
		return result
	}
	check(http.MethodGet, "", "", http.StatusNotFound)
	first := check(http.MethodGet, "test-token", "", http.StatusOK)
	if !strings.Contains(first.Body.String(), "effects/first.gspec") {
		t.Fatalf("worker response: %s", first.Body.String())
	}
	check(http.MethodPost, "test-token", `{"index":1}`, http.StatusConflict)
	check(http.MethodPost, "test-token", `{"index":0,"result":{"output":"gspec-output/first.zip","cached":true}}`, http.StatusNoContent)
	if result := <-reports; result.Output != "gspec-output/first.zip" || result.Cached == nil || !*result.Cached {
		t.Fatalf("unexpected report: %+v", result)
	}
}

func TestOutputFingerprintChecksArchiveMetadata(t *testing.T) {
	directory := t.TempDir()
	project, err := openProject(directory)
	if err != nil {
		t.Fatal(err)
	}
	defer project.root.Close()
	fingerprint := strings.Repeat("ab", 32)
	var bytes bytes.Buffer
	archive := zip.NewWriter(&bytes)
	entry, err := archive.Create("gspec-build.json")
	if err != nil {
		t.Fatal(err)
	}
	if err := json.NewEncoder(entry).Encode(map[string]string{"fingerprint": fingerprint}); err != nil {
		t.Fatal(err)
	}
	if err := archive.Close(); err != nil {
		t.Fatal(err)
	}
	target := filepath.Join(project.output, "effect.zip")
	if err := project.replace(target, bytes.Bytes()); err != nil {
		t.Fatal(err)
	}
	check := func() *httptest.ResponseRecorder {
		result := httptest.NewRecorder()
		project.readOutputFingerprint(result, httptest.NewRequest(http.MethodHead, "/api/project/output?path=effect.zip", nil))
		return result
	}
	if response := check(); response.Code != http.StatusNoContent || response.Header().Get("ETag") != `"`+fingerprint+`"` {
		t.Fatalf("missing fingerprint: %d, %q", response.Code, response.Header().Get("ETag"))
	}
	if err := project.replace(target, []byte("corrupt")); err != nil {
		t.Fatal(err)
	}
	if response := check(); response.Code != http.StatusNotFound {
		t.Fatalf("corrupt archive accepted: %d", response.Code)
	}
}
