package main

import (
	"bufio"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
)

type batchExportReport struct {
	Job     int    `json:"job"`
	Total   int    `json:"total"`
	Plan    string `json:"plan"`
	File    string `json:"file"`
	Profile string `json:"profile,omitempty"`
	batchResult
}

func batchPlanDigest(jobs []batchJob) string {
	hash := sha256.New()
	for _, job := range jobs {
		hash.Write(job.data)
		hash.Write([]byte{'\n'})
	}
	return hex.EncodeToString(hash.Sum(nil))
}

func failedBatchJobs(name, digest string, jobs []batchJob) ([]batchJob, error) {
	file, err := os.Open(name)
	if err != nil {
		return nil, err
	}
	defer file.Close()
	lines := bufio.NewScanner(io.LimitReader(file, 8<<20))
	lines.Buffer(make([]byte, 16<<10), 128<<10)
	seen := make(map[int]bool)
	for lines.Scan() {
		var report batchExportReport
		if err := json.Unmarshal(lines.Bytes(), &report); err != nil {
			return nil, fmt.Errorf("invalid batch report: %w", err)
		}
		if report.Plan != digest || report.Job < 1 || report.Job > len(jobs) || report.File != jobs[report.Job-1].file {
			return nil, errors.New("the retry report does not match this batch plan")
		}
		seen[report.Job] = report.Error != ""
	}
	if err := lines.Err(); err != nil {
		return nil, err
	}
	var failed []batchJob
	for _, job := range jobs {
		if seen[job.index] {
			failed = append(failed, job)
		}
	}
	return failed, nil
}
