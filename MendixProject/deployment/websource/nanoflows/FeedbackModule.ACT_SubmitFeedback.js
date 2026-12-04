import { addEnumerations, t } from "mendix";
import { FeedbackModule$SUB_Feedback_ResetLocalStorage } from "./FeedbackModule.SUB_Feedback_ResetLocalStorage.js";

export const FeedbackModule$ACT_SubmitFeedback = {
  "name": "FeedbackModule.ACT_SubmitFeedback",
  "useListParameterByReference": true,
  "instructions": [
    {
      "type": "microflowCall",
      "label": "b15e5aca-0fcc-4922-a38d-df4ad5b1f709",
      "operationId": "W3J95mpdU1msM17jUTz22w",
      "parameters": [
        {
          "name": "Feedback",
          "value": {
            "type": "variable",
            "variable": "Feedback"
          },
          "kind": "object"
        }
      ],
      "outputVar": "isValid"
    },
    {
      "type": "switch",
      "label": "4b1d7ae2-e24a-43f1-af49-934d1d189e85",
      "condition": {
        "type": "variable",
        "variable": "isValid"
      },
      "targets": {
        "true": "cd980188-6b56-4a70-ae9b-9a157d7b52b2",
        "false": "d7d7ef58-27a2-488f-97f6-1adda11deeb3"
      }
    },
    {
      "type": "return",
      "label": "d7d7ef58-27a2-488f-97f6-1adda11deeb3",
      "result": {
        "type": "literal",
        "value": null
      },
      "resultKind": "primitive"
    },
    {
      "type": "microflowCall",
      "label": "cd980188-6b56-4a70-ae9b-9a157d7b52b2",
      "operationId": "LaFDbv2M2F6YX8dyE8sCEw",
      "parameters": [
        {
          "name": "Feedback",
          "value": {
            "type": "variable",
            "variable": "Feedback"
          },
          "kind": "object"
        }
      ],
      "outputVar": "ResponseHelper"
    },
    {
      "type": "closeForm",
      "label": "f9e0b8c3-f2b3-45eb-bdcc-fc6150811e91",
      "numberOfPagesToClose": {
        "type": "literalNumeric",
        "value": "1"
      }
    },
    {
      "type": "switch",
      "label": "b00a5e46-c002-4437-97a5-841a20d03f15",
      "condition": {
        "type": "function",
        "name": "!=",
        "parameters": [
          {
            "type": "variable",
            "variable": "ResponseHelper"
          },
          {
            "type": "literal",
            "value": null
          }
        ]
      },
      "targets": {
        "true": "e725189b-dd93-4341-9b0d-8ff688421218",
        "false": "92136099-c519-4e0a-a838-e58cf3577adc"
      }
    },
    {
      "type": "jump",
      "label": "92136099-c519-4e0a-a838-e58cf3577adc",
      "target": "9474850a-cff5-47c5-aa70-12f42d379208"
    },
    {
      "type": "openForm",
      "label": "9474850a-cff5-47c5-aa70-12f42d379208",
      "path": "FeedbackModule/PopupFailure.page.xml",
      "params": {
        "name": "FeedbackModule/PopupFailure.page.xml",
        "location": "modal",
        "resizable": false
      }
    },
    {
      "type": "return",
      "label": "87dae5a2-7f8d-40d3-a99a-c5c40e9c6142",
      "result": {
        "type": "literal",
        "value": null
      },
      "resultKind": "primitive"
    },
    {
      "type": "openForm",
      "label": "e725189b-dd93-4341-9b0d-8ff688421218",
      "path": "FeedbackModule/PopupSuccess.page.xml",
      "params": {
        "name": "FeedbackModule/PopupSuccess.page.xml",
        "location": "modal",
        "resizable": false
      },
      "inputArgs": {
        "$Response": {
          "type": "variable",
          "variable": "ResponseHelper"
        }
      }
    },
    {
      "type": "nanoflowCall",
      "label": "0d560846-e6f4-4c87-81ba-e17831cb145b",
      "flow": () => FeedbackModule$SUB_Feedback_ResetLocalStorage,
      "parameters": [
        {
          "name": "Feedback",
          "value": {
            "type": "variable",
            "variable": "Feedback"
          },
          "kind": "object"
        }
      ]
    },
    {
      "type": "return",
      "label": "ac7df077-2fdc-42c6-a567-96a4e766a369",
      "result": {
        "type": "literal",
        "value": null
      },
      "resultKind": "primitive"
    }
  ]
};
