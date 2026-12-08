package main

import (
	"context"
	"fmt"
	"net/http"
	"os"

	"github.com/openai/openai-go/v4"
	"github.com/openai/openai-go/v4/option"
)

func homeHandler(w http.ResponseWriter, r *http.Request) {
	// Send a simple welcome message as a response
	fmt.Fprintf(w, "Welcome here!")
}

func main() {
	ctx := context.Backgound()
	client := openai.NewClient(
		option.WithBaseURL("https://openrouter.ai/api/v1/"),
		option.WithAPIKey(os.Getenv("OPENROUTER_API_KEY")),
	)

	// Register the handler for the root URL
	http.HandleFunc("/", homeHandler)
	fmt.Println("Server started on port 8080...")
	// Start the server on port 8080
	http.ListenAndServe(":8080", nil)
}
