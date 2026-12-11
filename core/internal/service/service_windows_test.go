//go:build windows

package service

import (
	"strings"
	"testing"
)

func TestServiceDefinitionGenerators(t *testing.T) {
	vbs := buildWindowsVBS(`C:\Users\me\AppData\Roaming\clovapi\bin\clovapi.exe`, 27484)
	if !strings.Contains(vbs, `serve --port 27484 --tray`) || !strings.Contains(vbs, `, 0, True`) {
		t.Fatalf("unexpected vbs: %s", vbs)
	}
	xmlText, err := buildWindowsTaskXML(`PC\me`, `C:\Users\me\clovapi-service.vbs`, `C:\Users\me\bin`)
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{
		`<LogonTrigger>`,
		`<ExecutionTimeLimit>PT0S</ExecutionTimeLimit>`,
		`<RestartOnFailure>`,
		`<Command>wscript.exe</Command>`,
		`<LogonType>InteractiveToken</LogonType>`,
	} {
		if !strings.Contains(xmlText, want) {
			t.Fatalf("expected %q in task xml:\n%s", want, xmlText)
		}
	}
}
