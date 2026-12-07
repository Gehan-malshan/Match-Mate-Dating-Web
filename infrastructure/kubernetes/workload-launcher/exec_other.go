//go:build !linux

package main

import "errors"

func replaceProcess([]string) error {
	return errors.New("workload execution is supported only on Linux")
}
