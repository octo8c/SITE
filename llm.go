package main

import (
	"context"
	"fmt"
	"utils"
	"github.com/openai/openai-go/v4"
	"github.com/openai/openai-go/v4/responses"
)

func get_param(question String){
	params := responses.ResponseNewParams{
		Model :"recursive/flint-v1.1:free",
		Input: responses.ResponseNewParamsInputUnion{OfString: openai.String(question)},
		Tools : []responses.ToolUnionParam{{
			OfFunction: &responses.FunctionToolParam{
				Name : "get_cv",
				Description : openai.String("Renvoie mon cv au format textuel"),
				Parameters : nil
			},
			OfFunction: &responses.FunctionToolParam{
				Name : "get_project_readme",
				Description : openai.String("Renvoie le ReadMe d'un projet pour avoir du contexte sur le projet")
				Parameters : map[string]any{
					"type" : "object",
					"properties" : map[string]any{
						"project" : map[string]string{
							"type" : "string",
						}
					},
					"required" : []string{"project"}
				},
			}

		}}
	}
}
func getproject_readme(){

}

func tool_calling(response){
	for _,item :=range response.Output {
		if item.Type == "function_call"{
			toolCall :=item.AsFunctionCall()
			if toolCall.Name == "get_cv" {
				file_content = utils.readFile("ressources/cv.txt")
			}else if toolCall.Name == "get_project_readme" {
				project_readme = getproject_readme()
			}else if toolCall.Name == "git_research" {
				
			}else {
				fmt.printf("Pas de tool avec ce nom la !")
			}
		}
	}
}

func llm_call(question String, client openai.Client,model String) {
	ctx := context.Background()

	params :=get_param(question)
	
	response, _ := client.Responses.New(ctx, params)

	call_response := tool_calling(response)
	
	resp, err := client.Responses.New(ctx, responses.ResponseNewParams{
		Input: responses.ResponseNewParamsInputUnion{OfString: openai.String(question)},
	})


	if err != nil {
		return resp
	} else {
		fmt.Printf("Voici l'erreur : ", err)
	}
}

func tool_calling() {

}
