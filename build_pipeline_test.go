package main

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestBatchProfilesAndRetryKeepOriginalJobNumbers(t *testing.T) {
	dir := t.TempDir()
	plan := filepath.Join(dir, "jobs.json")
	data := []byte(`{"project":".","profiles":{"web":{"width":600,"outputDir":"web/sprites","incremental":true}},"jobs":[{"profile":"web","file":"a.gspec","width":320},{"file":"b.gspec"}]}`)
	if err := os.WriteFile(plan, data, 0o600); err != nil {
		t.Fatal(err)
	}
	_, jobs, err := readBatchPlan(plan)
	if err != nil {
		t.Fatal(err)
	}
	var defaults map[string]any
	if err := json.Unmarshal(jobs[0].data, &defaults); err != nil {
		t.Fatal(err)
	}
	if defaults["width"] != float64(320) || defaults["outputDir"] != "web/sprites" || defaults["incremental"] != true {
		t.Fatalf("unexpected build options: %v", defaults)
	}
	digest := batchPlanDigest(jobs)
	var report bytes.Buffer
	encoder := json.NewEncoder(&report)
	encoder.Encode(batchExportReport{Plan: digest, Job: 1, File: "a.gspec", batchResult: batchResult{Output: "good"}})
	encoder.Encode(batchExportReport{Plan: digest, Job: 2, File: "b.gspec", batchResult: batchResult{Error: "missing"}})
	retry := filepath.Join(dir, "last.jsonl")
	if err := os.WriteFile(retry, report.Bytes(), 0o600); err != nil {
		t.Fatal(err)
	}
	failed, err := failedBatchJobs(retry, digest, jobs)
	if err != nil || len(failed) != 1 || failed[0].index != 2 {
		t.Fatalf("unexpected retry scope %v: %v", failed, err)
	}
	if _, err := failedBatchJobs(retry, "different", jobs); err == nil {
		t.Fatal("accepted a report belonging to another plan")
	}
}

func buildPipelineFixture(t *testing.T, filename, fingerprint string) {
	t.Helper()
	err := publishZip(filename, func(writer *zip.Writer) error {
		files := map[string]string{
			"media/texture.png":     "identical media bytes",
			"probe.pack.json":       `{"version":1,"kind":"gspec-pack","inventory":[{"files":["media/texture.png"]}]}`,
			"gspec-provenance.json": `{"version":1,"source":"probe.gspec","profile":"test"}`,
			"gspec-build.json":      fmt.Sprintf(`{"version":1,"fingerprint":%q}`, fingerprint),
		}
		for name, value := range files {
			entry, err := writer.Create(name)
			if err != nil {
				return err
			}
			if _, err := io.WriteString(entry, value); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}

func TestBuildPackSetAndManagedCleanup(t *testing.T) {
	dir := t.TempDir()
	output := filepath.Join(dir, "gspec-output")
	if err := os.Mkdir(output, 0o700); err != nil {
		t.Fatal(err)
	}
	old := filepath.Join(output, "probe--"+strings.Repeat("a", 20)+".zip")
	newest := filepath.Join(output, "probe--"+strings.Repeat("b", 20)+".zip")
	manual := filepath.Join(output, "manual.zip")
	buildPipelineFixture(t, old, strings.Repeat("a", 64))
	buildPipelineFixture(t, newest, strings.Repeat("b", 64))
	buildPipelineFixture(t, manual, strings.Repeat("c", 64))
	earlier := time.Now().Add(-time.Hour)
	if err := os.Chtimes(old, earlier, earlier); err != nil {
		t.Fatal(err)
	}
	bundle := filepath.Join(dir, "dedup.zip")
	if err := runBuilds([]string{"bundle", "--output", bundle, old, newest}, io.Discard, io.Discard); err != nil {
		t.Fatal(err)
	}
	reader, err := zip.OpenReader(bundle)
	if err != nil {
		t.Fatal(err)
	}
	_, _, report, checkErr := readPackSet(&reader.Reader)
	reader.Close()
	if checkErr != nil || report.Blobs != 5 || report.Entries != 8 || report.ReusedBytes == 0 {
		t.Fatalf("unexpected deduplicated ZIP report: %+v %v", report, checkErr)
	}
	unpacked := filepath.Join(dir, "unpacked")
	if err := os.Mkdir(unpacked, 0o700); err != nil {
		t.Fatal(err)
	}
	if err := runBuilds([]string{"unpack", "--into", unpacked, bundle}, io.Discard, io.Discard); err != nil {
		t.Fatal(err)
	}
	if err := verifyArchive(filepath.Join(unpacked, filepath.Base(old)), io.Discard); err != nil {
		t.Fatal(err)
	}
	if err := runBuilds([]string{"clean", "--project", dir, "--keep", "1", "--apply"}, io.Discard, io.Discard); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(old); !os.IsNotExist(err) {
		t.Fatal("old output was retained")
	}
	for _, name := range []string{manual, newest} {
		if _, err := os.Stat(name); err != nil {
			t.Fatalf("cleanup removed %s: %v", name, err)
		}
	}
}
