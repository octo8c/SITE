package main

import (
	"context"
	"encoding/json"
	"fmt"
	"os"

	"github.com/openai/openai-go/v4"
	"github.com/openai/openai-go/v4/responses"
)

// Remplace utils.readFile (une fonction en minuscule n'est pas exportée, donc
// inaccessible depuis un autre package).
func readFile(path string) string {
	data, err := os.ReadFile(path)
	if err != nil {
		return fmt.Sprintf("Erreur de lecture de %s : %v", path, err)
	}
	return string(data)
}

func get_tools() []responses.ToolUnionParam {
	return []responses.ToolUnionParam{
		{
			OfFunction: &responses.FunctionToolParam{
				Name:        "get_cv",
				Description: openai.String("Renvoie mon cv au format textuel"),
				Parameters: map[string]any{
					"type":       "object",
					"properties": map[string]any{},
				},
				Strict: openai.Bool(false),
			},
		},
		{
			OfFunction: &responses.FunctionToolParam{
				Name:        "get_project_readme",
				Description: openai.String("Renvoie le ReadMe d'un projet pour avoir du contexte sur le projet"),
				Parameters: map[string]any{
					"type": "object",
					"properties": map[string]any{
						"project": map[string]any{
							"type": "string",
						},
					},
					"required": []string{"project"},
				},
				Strict: openai.Bool(false),
			},
		},
	}
}

func get_param(question string, model string) responses.ResponseNewParams {
	params := responses.ResponseNewParams{
		Model: model, // ex : "recursive/flint-v1.1:free"
		Input: responses.ResponseNewParamsInputUnion{OfString: openai.String(question)},
		Tools: get_tools(),
	}
	return params
}

func getproject_readme(project string) string {
	switch project {
	case "mon_projet": // TODO : ajoute tes projets ici
		return readFile("ressources/readme/mon_projet.md")
	default:
		return readFile("ressources/readme/" + project + ".md")
	}
}

// Exécute chaque appel d'outil demandé par le modèle et renvoie, pour chacun,
// l'appel + son résultat, à renvoyer au modèle dans la 2e requête.
func tool_calling(response *responses.Response) []responses.ResponseInputItemUnionParam {
	var items []responses.ResponseInputItemUnionParam

	for _, item := range response.Output {
		if item.Type != "function_call" {
			continue
		}
		toolCall := item.AsFunctionCall()
		var result string

		if toolCall.Name == "get_cv" {
			result = readFile("ressources/cv.md")
		} else if toolCall.Name == "get_project_readme" {
			var args struct {
				Project string `json:"project"`
			}
			if err := json.Unmarshal([]byte(toolCall.Arguments), &args); err != nil {
				result = "Arguments invalides : " + err.Error()
			} else {
				result = getproject_readme(args.Project)
			}
		} else if toolCall.Name == "git_research" {
			result = "git_research n'est pas encore implémenté" // TODO
		} else {
			fmt.Println("Pas de tool avec ce nom la !")
			result = "Pas de tool avec ce nom la !"
		}

		// L'appel du modèle...
		call := toolCall.ToParam()
		items = append(items, responses.ResponseInputItemUnionParam{OfFunctionCall: &call})
		// ...puis le résultat, relié par le même call_id
		output := responses.ResponseInputItemParamOfFunctionCallOutput(result)
		output.OfFunctionCallOutput.CallID = openai.String(toolCall.CallID)
		items = append(items, output)
	}
	return items
}

func llm_call(question string, client openai.Client, model string) (*responses.Response, error) {
	ctx := context.Background()

	params := get_param(question, model)

	response, err := client.Responses.New(ctx, params)
	if err != nil {
		fmt.Println("Voici l'erreur :", err)
		return nil, err
	}

	toolItems := tool_calling(response)
	if len(toolItems) == 0 {
		// Le modèle a répondu directement, sans appeler d'outil
		return response, nil
	}

	// 2e appel : la question + les appels d'outils + leurs résultats
	input := responses.ResponseInputParam{
		responses.ResponseInputItemParamOfMessage(question, responses.EasyInputMessageRoleUser),
	}
	input = append(input, toolItems...)

	resp, err := client.Responses.New(ctx, responses.ResponseNewParams{
		Model: model,
		Input: responses.ResponseNewParamsInputUnion{OfInputItemList: input},
		Tools: get_tools(),
	})
	if err != nil {
		fmt.Println("Voici l'erreur :", err)
		return nil, err
	}
	return resp, nil
}
