package main

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestDryRunResolvesProfilesWithoutPublishing(t *testing.T) {
	directory := t.TempDir()
	plan := filepath.Join(directory, "jobs.json")
	if err := os.WriteFile(plan, []byte(`{"project":".","profiles":{"tiny":{"width":64,"height":32,"fps":12,"wavFormat":"pcm24"},"wide":{"width":720,"height":320,"fps":30,"wavFormat":"float32"}},"jobs":[{"file":"pulse.gspec","profile":"tiny"},{"file":"pulse.gspec","profile":"wide"}]}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(directory, "pulse.gspec"), []byte("effect"), 0o600); err != nil {
		t.Fatal(err)
	}
	var output bytes.Buffer
	if err := runBatch([]string{"--dry-run", plan}, &output, &output); err != nil || !strings.Contains(output.String(), `"width":64`) {
		t.Fatalf("dry run = %s (%v)", output.String(), err)
	}
	reports := json.NewDecoder(&output)
	for _, want := range []struct {
		Width, Height, FPS int
		WavFormat          string
	}{{64, 32, 12, "pcm24"}, {720, 320, 30, "float32"}} {
		var actual struct {
			Settings struct {
				Width, Height, FPS int
				WavFormat          string
			}
		}
		if err := reports.Decode(&actual); err != nil || actual.Settings != want {
			t.Fatalf("expected profile %+v, got %+v: %v", want, actual.Settings, err)
		}
	}
	if _, err := os.Stat(filepath.Join(directory, "gspec-output")); !os.IsNotExist(err) {
		t.Fatalf("dry run created output: %v", err)
	}
}

func TestArchiveChecksumsDetectRepackedContent(t *testing.T) {
	for _, content := range []string{"valid", "other"} {
		var buffer bytes.Buffer
		zipper := zip.NewWriter(&buffer)
		manifest := fmt.Sprintf(`{"version":1,"contents":[{"name":"source.gspec","size":5,"sha256":"%x"}]}`, sha256.Sum256([]byte("valid")))
		for name, text := range map[string]string{"source.gspec": content, "gspec-contents.json": manifest} {
			file, err := zipper.Create(name)
			if err != nil {
				t.Fatal(err)
			}
			if _, err := file.Write([]byte(text)); err != nil {
				t.Fatal(err)
			}
		}
		if err := zipper.Close(); err != nil {
			t.Fatal(err)
		}
		archive, err := zip.NewReader(bytes.NewReader(buffer.Bytes()), int64(buffer.Len()))
		if err != nil {
			t.Fatal(err)
		}
		report, err := checkArchive(archive, false)
		if content == "valid" && (err != nil || !report.Checksums) || content != "valid" && (err == nil || !strings.Contains(err.Error(), "checksum mismatch")) {
			t.Fatalf("check %q = %+v (%v)", content, report, err)
		}
	}
}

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
