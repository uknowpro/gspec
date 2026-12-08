package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"log"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"time"
)

const exportLogName = ".gspec-export-log.jsonl"
const exportLogWindow = 128 << 10
const exportHistoryLimit = 30

type exportLogEntry struct {
	Time   time.Time `json:"time"`
	Path   string    `json:"path"`
	Status string    `json:"status"`
}

func (p *project) recordExport(output, filename, status string) {
	file, err := p.root.OpenFile(filepath.Join(output, exportLogName), os.O_WRONLY|os.O_APPEND|os.O_CREATE, 0o644)
	if err != nil {
		log.Printf("write project export log: %v", err)
		return
	}
	entry := exportLogEntry{time.Now().UTC(), path.Join(p.output, filename), status}
	err = json.NewEncoder(file).Encode(entry)
	if err = errors.Join(err, file.Close()); err != nil {
		log.Printf("write project export log: %v", err)
	}
}

func (p *project) exportHistory(w http.ResponseWriter, _ *http.Request) {
	entries, err := p.readExportHistory(filepath.FromSlash(path.Join(p.output, exportLogName)))
	if err != nil {
		http.Error(w, "Could not read the project export log", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(entries)
}

func (p *project) readExportHistory(name string) ([]exportLogEntry, error) {
	entries := make([]exportLogEntry, 0, exportHistoryLimit)
	file, err := p.root.Open(name)
	if errors.Is(err, fs.ErrNotExist) {
		return entries, nil
	}
	if err != nil {
		return nil, err
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil {
		return nil, err
	}
	if !info.Mode().IsRegular() {
		return nil, errors.New("export log is not a regular file")
	}
	start := max(0, info.Size()-exportLogWindow)
	if _, err := file.Seek(start, io.SeekStart); err != nil {
		return nil, err
	}
	data, err := io.ReadAll(io.LimitReader(file, exportLogWindow))
	if err != nil {
		return nil, err
	}
	if start > 0 {
		_, data, _ = bytes.Cut(data, []byte{'\n'})
	}
	lines := bytes.Split(data, []byte{'\n'})
	for index := len(lines) - 1; index >= 0 && len(entries) < exportHistoryLimit; index-- {
		var entry exportLogEntry
		if json.Unmarshal(lines[index], &entry) == nil && !entry.Time.IsZero() && entry.Path != "" {
			entries = append(entries, entry)
		}
	}
	return entries, nil
}
