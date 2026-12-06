package main

import (
	"archive/zip"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"strings"
)

const packSetLimit = 512 << 20

type packSetEntry struct {
	Name string `json:"name"`
	Hash string `json:"sha256"`
}
type packSetArchive struct {
	Name    string         `json:"name"`
	Entries []packSetEntry `json:"entries"`
}
type packSet struct {
	Version  int              `json:"version"`
	Archives []packSetArchive `json:"archives"`
}
type packSetReport struct {
	Archives    int    `json:"archives"`
	Entries     int    `json:"entries"`
	Blobs       int    `json:"blobs"`
	Bytes       uint64 `json:"bytes"`
	ReusedBytes uint64 `json:"reusedBytes"`
}

func runPackSetExport(args []string, output, diagnostics io.Writer) error {
	flags := flag.NewFlagSet("gspec builds bundle", flag.ContinueOnError)
	flags.SetOutput(diagnostics)
	target := flags.String("output", "", "destination pack set ZIP")
	if err := flags.Parse(args); errors.Is(err, flag.ErrHelp) {
		return nil
	} else if err != nil {
		return err
	}
	if !strings.HasSuffix(*target, ".zip") || flags.NArg() < 2 || flags.NArg() > 32 {
		return errors.New("usage: gspec builds bundle --output output.zip pack-a.zip pack-b.zip")
	}
	var report packSetReport
	err := publishZip(*target, func(writer *zip.Writer) error {
		var failure error
		report, failure = writePackSet(writer, flags.Args())
		return failure
	})
	if err != nil {
		return err
	}
	return json.NewEncoder(output).Encode(report)
}

func runPackSetUnpack(args []string, output, diagnostics io.Writer) error {
	flags := flag.NewFlagSet("gspec builds unpack", flag.ContinueOnError)
	flags.SetOutput(diagnostics)
	into := flags.String("into", "", "existing destination directory")
	if err := flags.Parse(args); errors.Is(err, flag.ErrHelp) {
		return nil
	} else if err != nil {
		return err
	}
	if *into == "" || flags.NArg() != 1 {
		return errors.New("usage: gspec builds unpack --into directory bundle.zip")
	}
	info, err := os.Stat(*into)
	if err != nil || !info.IsDir() {
		return errors.New("choose an existing output directory")
	}
	archive, err := zip.OpenReader(flags.Arg(0))
	if err != nil {
		return err
	}
	defer archive.Close()
	index, blobs, _, err := readPackSet(&archive.Reader)
	if err != nil {
		return err
	}
	for _, item := range index.Archives {
		target := filepath.Join(*into, item.Name)
		if _, err := os.Lstat(target); !errors.Is(err, fs.ErrNotExist) {
			return fmt.Errorf("cannot unpack over an existing file: %s", item.Name)
		}
	}
	for _, item := range index.Archives {
		target := filepath.Join(*into, item.Name)
		err := publishZip(target, func(writer *zip.Writer) error {
			for _, ref := range item.Entries {
				if err := transferZipEntry(writer, ref.Name, zip.Store, blobs[ref.Hash]); err != nil {
					return err
				}
			}
			return nil
		})
		if err != nil {
			return err
		}
		fmt.Fprintln(output, target)
	}
	return nil
}

func publishZip(name string, write func(*zip.Writer) error) error {
	temp, err := os.CreateTemp(filepath.Dir(name), ".gspec-packset-")
	if err != nil {
		return err
	}
	defer os.Remove(temp.Name())
	writer := zip.NewWriter(temp)
	if err := errors.Join(write(writer), writer.Close(), temp.Close()); err != nil {
		return err
	}
	return os.Link(temp.Name(), name)
}

func validPackSetName(name string) bool {
	return fs.ValidPath(name) && name != "." && !strings.ContainsAny(name, "\\:")
}

func validBundleFile(name string) bool {
	return validPackSetName(name) && path.Base(name) == name && strings.HasSuffix(name, ".zip")
}

func transferZipEntry(writer *zip.Writer, name string, method uint16, source *zip.File) error {
	if source == nil {
		return fmt.Errorf("missing ZIP content for %q", name)
	}
	to, err := writer.CreateHeader(&zip.FileHeader{Name: name, Method: method})
	if err != nil {
		return err
	}
	from, err := source.Open()
	if err != nil {
		return err
	}
	n, readErr := io.Copy(to, io.LimitReader(from, int64(source.UncompressedSize64)+1))
	closeErr := from.Close()
	if err := errors.Join(readErr, closeErr); err != nil || uint64(n) != source.UncompressedSize64 {
		return fmt.Errorf("invalid ZIP entry %q", source.Name)
	}
	return nil
}

func zipEntryHash(entry *zip.File) (string, error) {
	reader, err := entry.Open()
	if err != nil {
		return "", err
	}
	digest := sha256.New()
	n, readErr := io.Copy(digest, io.LimitReader(reader, int64(entry.UncompressedSize64)+1))
	closeErr := reader.Close()
	if err := errors.Join(readErr, closeErr); err != nil || uint64(n) != entry.UncompressedSize64 {
		return "", fmt.Errorf("invalid ZIP entry %q", entry.Name)
	}
	return hex.EncodeToString(digest.Sum(nil)), nil
}

func writePackSet(writer *zip.Writer, paths []string) (packSetReport, error) {
	index := packSet{Version: 1}
	var report packSetReport
	names := make(map[string]bool)
	seen := make(map[string]bool)
	for _, filename := range paths {
		name := filepath.Base(filename)
		lower := strings.ToLower(name)
		if !validBundleFile(name) || names[lower] {
			return report, fmt.Errorf("invalid or duplicate archive name %q", name)
		}
		names[lower] = true
		item, failure := bundleOnePack(writer, seen, filename, name, &report)
		if failure != nil {
			return report, failure
		}
		index.Archives = append(index.Archives, item)
	}
	target, err := writer.Create("gspec-packset.json")
	if err != nil {
		return report, err
	}
	report.Archives = len(index.Archives)
	return report, json.NewEncoder(target).Encode(index)
}

func bundleOnePack(writer *zip.Writer, seen map[string]bool, filename, name string, report *packSetReport) (packSetArchive, error) {
	item := packSetArchive{Name: name}
	archive, err := zip.OpenReader(filename)
	if err != nil {
		return item, err
	}
	defer archive.Close()
	if _, err := checkArchive(&archive.Reader, true); err != nil {
		return item, fmt.Errorf("%s: %w", name, err)
	}
	for _, file := range archive.File {
		digest, err := zipEntryHash(file)
		if err != nil {
			return item, err
		}
		item.Entries = append(item.Entries, packSetEntry{Name: file.Name, Hash: digest})
		report.Entries++
		if seen[digest] {
			report.ReusedBytes += file.UncompressedSize64
			continue
		}
		if file.UncompressedSize64 > packSetLimit-report.Bytes || report.Blobs >= 24000 {
			return item, errors.New("pack set exceeds the unique-content limit")
		}
		if err := transferZipEntry(writer, "content/"+digest, zip.Deflate, file); err != nil {
			return item, err
		}
		seen[digest] = true
		report.Blobs++
		report.Bytes += file.UncompressedSize64
	}
	return item, nil
}

func readPackSet(archive *zip.Reader) (packSet, map[string]*zip.File, packSetReport, error) {
	var index packSet
	if err := decodeZipJSON(archive, "gspec-packset.json", &index, 32<<20); err != nil {
		return index, nil, packSetReport{}, err
	}
	report := packSetReport{Archives: len(index.Archives)}
	if index.Version != 1 || report.Archives < 2 || report.Archives > 32 || len(archive.File) > 24001 {
		return index, nil, report, errors.New("invalid GSpec pack set")
	}
	blobs := make(map[string]*zip.File)
	for _, file := range archive.File {
		if file.Name == "gspec-packset.json" {
			continue
		}
		hash, ok := strings.CutPrefix(file.Name, "content/")
		bytes, err := hex.DecodeString(hash)
		if !ok || err != nil || len(bytes) != sha256.Size || blobs[hash] != nil || file.Mode()&fs.ModeType != 0 ||
			file.UncompressedSize64 > packSetLimit-report.Bytes {
			return index, nil, report, fmt.Errorf("invalid pack set content %q", file.Name)
		}
		if actual, err := zipEntryHash(file); err != nil || actual != hash {
			return index, nil, report, fmt.Errorf("content checksum does not match %q", file.Name)
		}
		blobs[hash] = file
		report.Blobs++
		report.Bytes += file.UncompressedSize64
	}
	if err := checkPackSetEntries(index, blobs, &report); err != nil {
		return index, nil, report, err
	}
	return index, blobs, report, nil
}

func checkPackSetEntries(index packSet, blobs map[string]*zip.File, report *packSetReport) error {
	archives := make(map[string]bool)
	linked := make(map[string]bool)
	for _, item := range index.Archives {
		key := strings.ToLower(item.Name)
		if !validBundleFile(item.Name) || archives[key] || len(item.Entries) == 0 || len(item.Entries) > 12000 {
			return fmt.Errorf("invalid pack set output %q", item.Name)
		}
		archives[key] = true
		files := make(map[string]bool)
		var size uint64
		for _, ref := range item.Entries {
			name := strings.ToLower(ref.Name)
			blob := blobs[ref.Hash]
			if !validPackSetName(ref.Name) || files[name] || blob == nil || blob.UncompressedSize64 > maxOutputSize-size {
				return fmt.Errorf("invalid pack set reference %q", ref.Name)
			}
			files[name] = true
			size += blob.UncompressedSize64
			report.Entries++
			if linked[ref.Hash] {
				report.ReusedBytes += blob.UncompressedSize64
			}
			linked[ref.Hash] = true
		}
	}
	if len(linked) != len(blobs) {
		return errors.New("unlisted blobs in pack set")
	}
	return nil
}
