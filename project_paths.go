package main

import (
	"errors"
	"fmt"
	"io/fs"
	"path"
	"strings"
)

func checkPathSpelling(root fs.FS, name string) error {
	parent := "."
	for _, part := range strings.Split(name, "/") {
		files, err := fs.ReadDir(root, parent)
		if errors.Is(err, fs.ErrNotExist) {
			return nil
		}
		if err != nil {
			return err
		}
		exact := false
		for _, file := range files {
			if file.Name() == part {
				exact = true
			} else if strings.EqualFold(file.Name(), part) {
				return fmt.Errorf("path casing conflicts at %q and %q", path.Join(parent, part), path.Join(parent, file.Name()))
			}
		}
		if !exact {
			return nil
		}
		parent = path.Join(parent, part)
	}
	return nil
}
