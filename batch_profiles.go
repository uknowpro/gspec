package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"path"
	"regexp"
	"strings"
)

var profileName = regexp.MustCompile("^[a-z][a-z0-9_-]{0,47}$")
var outputFolderName = regexp.MustCompile("^[a-z][a-z0-9_-]{0,63}$")

func normalizeBatchJob(raw json.RawMessage, profiles map[string]map[string]json.RawMessage) (string, string, json.RawMessage, error) {
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(raw, &fields); err != nil || fields == nil {
		return "", "", nil, errors.New("expected a batch job object")
	}
	value := func(key string) string {
		var text string
		_ = json.Unmarshal(fields[key], &text)
		return text
	}
	source := value("file")
	if !strings.HasSuffix(source, ".gspec") {
		return "", "", nil, errors.New("expected a project-relative .gspec file")
	}
	if _, err := projectPath(source); err != nil {
		return "", "", nil, err
	}
	if profile, ok := fields["profile"]; ok {
		name := value("profile")
		defaults, known := profiles[name]
		if profile == nil || !known || !profileName.MatchString(name) {
			return "", "", nil, fmt.Errorf("unknown build profile %q", name)
		}
		for key, value := range defaults {
			if _, provided := fields[key]; !provided {
				fields[key] = value
			}
		}
	}
	if output, ok := fields["outputDir"]; ok {
		var directory string
		if err := json.Unmarshal(output, &directory); err != nil || !validOutputDirectory(directory) {
			return "", "", nil, errors.New("outputDir needs a safe relative folder within the configured output")
		}
	}
	if format, ok := fields["textureFormat"]; ok {
		var name string
		if err := json.Unmarshal(format, &name); err != nil || name != "png" && name != "webp" {
			return "", "", nil, errors.New("textureFormat must be png or webp")
		}
	}
	if include, ok := fields["includeSources"]; ok {
		var enabled bool
		if err := json.Unmarshal(include, &enabled); err != nil || string(include) == "null" {
			return "", "", nil, errors.New("includeSources must be a boolean")
		}
	}
	encoded, err := json.Marshal(fields)
	return source, value("profile"), encoded, err
}

func validateBuildProfiles(profiles map[string]map[string]json.RawMessage) error {
	if len(profiles) > 32 {
		return errors.New("use up to 32 build profiles")
	}
	fields := map[string]bool{
		"width": true, "height": true, "fps": true, "mode": true, "wavFormat": true, "vorbis": true,
		"textureFormat": true, "textureQuality": true, "stems": true, "bakeCamera": true,
		"outputDir": true, "includeSources": true, "incremental": true, "groupStems": true, "sceneCast": true,
		"renderProfile": true, "resumeFrames": true,
	}
	for name, profile := range profiles {
		if !profileName.MatchString(name) || profile == nil {
			return fmt.Errorf("invalid build profile %q", name)
		}
		for key := range profile {
			if !fields[key] {
				return fmt.Errorf("profile %q has unsupported field %q", name, key)
			}
		}
	}
	return nil
}

func validOutputDirectory(name string) bool {
	if name == "" {
		return true
	}
	if !fs.ValidPath(name) || name == "." || strings.ContainsAny(name, "\\:") {
		return false
	}
	for _, item := range strings.Split(name, "/") {
		if !outputFolderName.MatchString(strings.ToLower(item)) {
			return false
		}
	}
	return true
}

func outputFilePath(name string) (string, error) {
	directory := path.Dir(name)
	if directory != "." && !validOutputDirectory(directory) {
		return "", errors.New("invalid output directory")
	}
	return projectPath(name)
}
