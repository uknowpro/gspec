package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"image/png"
	"io"
	"io/fs"
	"net/http"
	"os"
	"path"
	"regexp"
	"sort"
	"strconv"
	"strings"
)

type unityAsset struct {
	Path           string            `json:"path"`
	Kind           string            `json:"kind"`
	GUID           string            `json:"guid,omitempty"`
	Width          int               `json:"width,omitempty"`
	Height         int               `json:"height,omitempty"`
	LengthMS       float64           `json:"lengthMs,omitempty"`
	SampleRate     float64           `json:"sampleRate,omitempty"`
	Loop           bool              `json:"loop,omitempty"`
	Sprites        []unitySprite     `json:"sprites,omitempty"`
	Animation      []unitySpriteKey  `json:"animation,omitempty"`
	Events         []unityClipEvent  `json:"events,omitempty"`
	References     []string          `json:"references,omitempty"`
	ReferencePaths map[string]string `json:"referencePaths,omitempty"`
	Supported      []string          `json:"supported,omitempty"`
	Notes          []string          `json:"notes,omitempty"`
	Draft          string            `json:"draft,omitempty"`
}

type unitySprite struct {
	Name  string     `json:"name"`
	ID    string     `json:"id,omitempty"`
	Rect  [4]int     `json:"rect"`
	Pivot [2]float64 `json:"pivot"`
}

type unitySpriteKey struct {
	At   float64 `json:"atMs"`
	ID   string  `json:"id"`
	GUID string  `json:"guid"`
}

type unityClipEvent struct {
	At   float64 `json:"atMs"`
	Name string  `json:"name"`
}

type unityInventory struct {
	Assets            []unityAsset `json:"assets"`
	Truncated         bool         `json:"truncated,omitempty"`
	MissingReferences int          `json:"missingReferences"`
}

var (
	unityGUID          = regexp.MustCompile(`\bguid:[ \t]*([0-9a-f]{32})\b`)
	unityName          = regexp.MustCompile(`[^a-zA-Z0-9_-]+`)
	unitySpriteValue   = regexp.MustCompile(`\btime:[ \t]*((?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)[ \t]*\r?\n[ \t]+value:[ \t]*\{fileID:[ \t]*(-?\d+),[ \t]*guid:[ \t]*([a-f0-9]{32})`)
	unityNumber        = regexp.MustCompile(`^[+-]?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)(?:[eE][+-]?\d+)?$`)
	unityParticleStart = regexp.MustCompile(`(?m)^ParticleSystem:[ \t\r]*$`)
	unityEventStart    = regexp.MustCompile(`(?m)^[ \t]*- time:`)
	unityEventName     = regexp.MustCompile(`^[a-zA-Z][a-zA-Z0-9_-]{0,63}$`)
)

type unityOpen func(string) (io.ReadCloser, error)

func unityFileText(open unityOpen, name string, limit int64) string {
	file, err := open(name)
	if err != nil {
		return ""
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, limit+1))
	if err != nil || int64(len(data)) > limit {
		return ""
	}
	return string(data)
}

func unityScalar(text, key string) string {
	for _, line := range strings.Split(text, "\n") {
		line = strings.TrimSpace(line)
		if value, ok := strings.CutPrefix(line, key+":"); ok {
			return strings.TrimSpace(strings.Trim(value, ` "'`))
		}
	}
	return ""
}

func unityFloat(value string) (float64, bool) {
	if !unityNumber.MatchString(value) {
		return 0, false
	}
	n, err := strconv.ParseFloat(value, 64)
	return n, err == nil
}

func unityIndent(line string) int {
	return len(line) - len(strings.TrimLeft(line, " \t"))
}

func unitySection(text, key string) string {
	lines := strings.Split(text, "\n")
	for index, line := range lines {
		if strings.TrimSpace(line) != key+":" {
			continue
		}
		indent := unityIndent(line)
		last := index + 1
		for last < len(lines) {
			candidate := strings.TrimSpace(lines[last])
			if candidate != "" && (unityIndent(lines[last]) < indent ||
				unityIndent(lines[last]) == indent && !strings.HasPrefix(candidate, "- ")) {
				break
			}
			last++
		}
		return strings.Join(lines[index+1:last], "\n")
	}
	return ""
}

func unitySprites(meta string, height, width int) []unitySprite {
	lines := strings.Split(unitySection(unitySection(meta, "spriteSheet"), "sprites"), "\n")
	var sprites []unitySprite
	for index := 0; index < len(lines); {
		line := strings.TrimSpace(lines[index])
		if !strings.HasPrefix(line, "- serializedVersion:") {
			index++
			continue
		}
		indent := unityIndent(lines[index])
		start := index
		for index++; index < len(lines) &&
			!(unityIndent(lines[index]) == indent && strings.HasPrefix(strings.TrimSpace(lines[index]), "- ")); index++ {
		}
		unit := strings.Join(lines[start:index], "\n")
		rect := unitySection(unit, "rect")
		x, _ := unityFloat(unityScalar(rect, "x"))
		y, _ := unityFloat(unityScalar(rect, "y"))
		w, _ := unityFloat(unityScalar(rect, "width"))
		h, _ := unityFloat(unityScalar(rect, "height"))
		if x < 0 || y < 0 || w < 1 || h < 1 || x+w > float64(width) || y+h > float64(height) {
			continue
		}
		pivot := [2]float64{.5, .5}
		if value := unityScalar(unit, "pivot"); strings.HasPrefix(value, "{x:") {
			left, right, ok := strings.Cut(strings.Trim(value, "{}"), ",")
			px, xOK := unityFloat(strings.TrimSpace(strings.TrimPrefix(left, "x:")))
			py, yOK := unityFloat(strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(right), "y:")))
			if ok && xOK && yOK && px >= 0 && px <= 1 && py >= 0 && py <= 1 {
				pivot = [2]float64{px, 1 - py}
			}
		}
		sprites = append(sprites, unitySprite{Name: unityScalar(unit, "name"), ID: unityScalar(unit, "internalID"),
			Rect: [4]int{int(x), height - int(y+h), int(w), int(h)}, Pivot: pivot})
	}
	return sprites
}

func unityParticleDraft(name, text string) string {
	if !unityParticleStart.MatchString(text) {
		return ""
	}
	initial := unitySection(text, "InitialModule")
	if initial == "" {
		return ""
	}
	var visual []string
	lifetime := ""
	lengthMS := 1000.0
	for _, setting := range []struct {
		source, target, unit string
		factor, min, max     float64
	}{
		{"startLifetime", "lifetime", "ms", 1000, 1, 120000},
		{"startSpeed", "speedMin", "px/s", 100, 0, 2000},
		{"startSize", "size", "px", 100, 1, 2048},
		{"gravityModifier", "gravity", "px/s2", 981, -3000, 3000},
	} {
		curve := unitySection(initial, setting.source)
		if unityScalar(curve, "minMaxState") != "0" {
			continue
		}
		if number, ok := unityFloat(unityScalar(curve, "scalar")); ok && number*setting.factor >= setting.min && number*setting.factor <= setting.max {
			value := number * setting.factor
			assignment := fmt.Sprintf("%s = %s%s", setting.target, strconv.FormatFloat(value, 'f', 4, 64), setting.unit)
			if setting.target == "lifetime" {
				lengthMS = value
				lifetime = "\n      " + assignment
			} else {
				visual = append(visual, "\n      "+assignment)
				if setting.target == "speedMin" {
					visual = append(visual, "\n      "+strings.Replace(assignment, "speedMin", "speedMax", 1))
				}
			}
		}
	}
	if len(visual) == 0 && lifetime == "" {
		return ""
	}
	label := strings.ToLower(strings.Trim(unityName.ReplaceAllString(strings.TrimSuffix(path.Base(name), path.Ext(name)), "_"), "_-"))
	if label == "" || label[0] < 'a' || label[0] > 'z' {
		label = "effect_" + label
	}
	label = label[:min(len(label), 60)]
	return fmt.Sprintf("gspec 1\n\neffect %q {\n  timeline {\n    length = %.4fms\n  }\n\n  cue \"emitter\" {\n    timing {\n      at = 0ms%s\n    }\n    visual \"particles\" {%s\n    }\n  }\n}\n", label, lengthMS, lifetime, strings.Join(visual, ""))
}

func unityClipEvents(text string) []unityClipEvent {
	section := unitySection(text, "m_Events")
	starts := unityEventStart.FindAllStringIndex(section, 4096)
	var events []unityClipEvent
	for index, start := range starts {
		end := len(section)
		if index+1 < len(starts) {
			end = starts[index+1][0]
		}
		row := "time:" + section[start[1]:end]
		at, valid := unityFloat(unityScalar(row, "time"))
		name := unityScalar(row, "functionName")
		if name == "OnGSpecMarker" {
			name = unityScalar(row, "data")
		}
		if valid && at >= 0 && at <= 120 && unityEventName.MatchString(name) {
			events = append(events, unityClipEvent{At: at * 1000, Name: name})
		}
	}
	return events
}

func inspectUnity(files fs.FS, selected string) (unityInventory, error) {
	var names []string
	err := fs.WalkDir(files, "Assets", func(name string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if entry.Type().IsRegular() && !strings.HasSuffix(name, ".meta") {
			names = append(names, name)
		}
		return nil
	})
	if err != nil {
		return unityInventory{}, fmt.Errorf("read Unity Assets: %w", err)
	}
	return inspectUnityInputs(names, selected, func(name string) (io.ReadCloser, error) {
		info, err := fs.Stat(files, name)
		if err != nil {
			return nil, err
		}
		if !info.Mode().IsRegular() {
			return nil, fs.ErrInvalid
		}
		return files.Open(name)
	})
}

func inspectUnityInputs(names []string, selected string, open unityOpen) (unityInventory, error) {
	inventory := unityInventory{Assets: make([]unityAsset, 0)}
	if selected != "" {
		if _, err := projectPath(selected); err != nil || !strings.HasPrefix(selected, "Assets/") {
			return inventory, errors.New("Select a path below Unity Assets")
		}
	}
	guids := make(map[string]string)
	for _, name := range names {
		kind := map[string]string{".png": "sprite", ".prefab": "prefab", ".anim": "clip", ".mat": "material",
			".asset": "data", ".spriteatlas": "atlas", ".spriteatlasv2": "atlas"}[strings.ToLower(path.Ext(name))]
		meta := unityFileText(open, name+".meta", 256<<10)
		guid := unityGUID.FindStringSubmatch(meta)
		if len(guid) > 0 {
			guids[guid[1]] = name
		}
		if kind == "" || (selected != "" && selected != name) {
			continue
		}
		if len(inventory.Assets) >= 20000 {
			inventory.Truncated = true
			continue
		}
		asset := unityAsset{Path: name, Kind: kind}
		if len(guid) > 0 {
			asset.GUID = guid[1]
		}
		if kind == "sprite" {
			if file, err := open(name); err == nil {
				size, err := png.DecodeConfig(io.LimitReader(file, 64<<10))
				file.Close()
				if err == nil {
					asset.Width, asset.Height = size.Width, size.Height
					asset.Sprites = unitySprites(meta, size.Height, size.Width)
					asset.Supported = []string{"pixels"}
					if len(asset.Sprites) > 0 {
						asset.Supported = append(asset.Supported, "sprite rectangles and normalized pivots")
					}
				}
			}
		} else {
			content := unityFileText(open, name, 2<<20)
			seen := make(map[string]bool)
			for _, item := range unityGUID.FindAllStringSubmatch(content, 1024) {
				if item[1] != strings.Repeat("0", 32) && !seen[item[1]] {
					seen[item[1]] = true
					asset.References = append(asset.References, item[1])
				}
			}
			sort.Strings(asset.References)
			switch kind {
			case "clip":
				if duration, ok := unityFloat(unityScalar(content, "m_StopTime")); ok {
					asset.LengthMS = duration * 1000
				}
				asset.SampleRate, _ = unityFloat(unityScalar(content, "m_SampleRate"))
				asset.Loop = unityScalar(content, "m_LoopTime") == "1"
				curves := unitySection(content, "m_PPtrCurves")
				if strings.Count(curves, "attribute: m_Sprite") == 1 && strings.Count(curves, "- curve:") == 1 {
					for _, match := range unitySpriteValue.FindAllStringSubmatch(curves, 4096) {
						if at, ok := unityFloat(match[1]); ok && at <= 120 {
							asset.Animation = append(asset.Animation, unitySpriteKey{At: at * 1000, ID: match[2], GUID: match[3]})
						}
					}
				}
				if len(asset.Animation) != 0 {
					asset.Supported = []string{"sprite frame times and source references"}
					asset.Events = unityClipEvents(content)
					if len(asset.Events) > 0 {
						asset.Supported = append(asset.Supported, "AnimationEvent names and times as sprite markers")
					}
				}
				asset.Notes = []string{"Callback parameters, transform curves and Animator graphs require engine authoring."}
			case "prefab":
				asset.Draft = unityParticleDraft(name, content)
				if asset.Draft != "" {
					asset.Supported = []string{"supported lifetime, speed, size and gravity constants of the first emitter at 100 px/unit"}
				}
				asset.Notes = []string{"Custom behavior, shader state and unsupported particle modules require review."}
			case "material":
				asset.Notes = []string{"Shader and material references are inventoried for review."}
			}
		}
		inventory.Assets = append(inventory.Assets, asset)
	}
	if selected != "" && len(inventory.Assets) == 0 {
		return inventory, fs.ErrNotExist
	}
	for index := range inventory.Assets {
		asset := &inventory.Assets[index]
		for _, guid := range asset.References {
			if name, ok := guids[guid]; ok {
				if asset.ReferencePaths == nil {
					asset.ReferencePaths = make(map[string]string)
				}
				asset.ReferencePaths[guid] = name
			} else {
				inventory.MissingReferences++
			}
		}
	}
	return inventory, nil
}

func runUnityInspect(args []string, output io.Writer) error {
	if len(args) != 2 && len(args) != 3 || len(args) > 0 && args[0] != "inspect" {
		return errors.New("usage: gspec unity inspect project-or-package [Assets/path]")
	}
	source := ""
	if len(args) == 3 {
		source = args[2]
	}
	if strings.EqualFold(path.Ext(args[1]), ".unitypackage") {
		file, err := os.Open(args[1])
		if err != nil {
			return err
		}
		defer file.Close()
		data, err := io.ReadAll(io.LimitReader(file, unityPackageCompressed+1))
		if err != nil {
			return err
		}
		index, err := indexUnityPackage(data)
		if err != nil {
			return err
		}
		inventory, err := inspectUnityPackage(data, index, source)
		if err != nil {
			return err
		}
		return json.NewEncoder(output).Encode(inventory)
	}

	root, err := os.OpenRoot(args[1])
	if err != nil {
		return err
	}
	defer root.Close()
	inventory, err := inspectUnity(root.FS(), source)
	if err != nil {
		return err
	}
	return json.NewEncoder(output).Encode(inventory)
}

func (p *project) inspectUnity(w http.ResponseWriter, r *http.Request) {
	inventory, err := inspectUnity(p.root.FS(), r.URL.Query().Get("path"))
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(inventory)
}
