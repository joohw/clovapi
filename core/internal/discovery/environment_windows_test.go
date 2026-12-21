package discovery

import (
	"os"
	"testing"
)

type fakeEnvironment map[string]string

func (k fakeEnvironment) GetStringValue(name string) (string, uint32, error) {
	return k[name], 1, nil
}

func (k fakeEnvironment) DeleteValue(name string) error {
	delete(k, name)
	return nil
}

func TestRemoveOnlyMatchingUserEnvironment(t *testing.T) {
	values := map[string]string{"OPENAI_API_KEY": "example", "OPENAI_BASE_URL": "https://example.test"}
	key := fakeEnvironment{"ARK_API_KEY": "unrelated"}
	for name, value := range values {
		t.Setenv(name, value)
		key[name] = value
	}
	key["OPENAI_API_KEY"] = "changed"
	if clearEnvironment(key, values) == nil || len(key) != 3 {
		t.Fatal("changed user settings should cancel the removal")
	}
	key["OPENAI_API_KEY"] = "example"
	if err := clearEnvironment(key, values); err != nil {
		t.Fatal(err)
	}
	for name := range values {
		if _, ok := os.LookupEnv(name); ok {
			t.Fatalf("%s still set in process", name)
		}
	}
	if len(key) != 1 || key["ARK_API_KEY"] != "unrelated" {
		t.Fatal("unexpected remaining user environment")
	}
}
