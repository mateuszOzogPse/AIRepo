import { addEnumerations, t } from "mendix";

export const FeedbackModule$ACT_Feedback_TriggerScreenshotMode = {
  "name": "FeedbackModule.ACT_Feedback_TriggerScreenshotMode",
  "useListParameterByReference": true,
  "instructions": [
    {
      "type": "closeForm",
      "label": "863562f8-bce1-422e-ad4d-5fc24871dddb"
    },
    {
      "type": "javaScriptActionCall",
      "label": "994eb434-96fa-4e37-b098-a7cf6c7f1944",
      "action": () => require("C:/DEV/mendix/AIAppMobile/javascriptsource/feedbackmodule/actions/JS_ToggleFeedbackScreenshotWidget").JS_ToggleFeedbackScreenshotWidget,
      "outputVar": "base64FromWidget",
      "parameters": []
    },
    {
      "type": "switch",
      "label": "d0506927-565d-4e65-ae84-08f9b12a871e",
      "condition": {
        "type": "function",
        "name": "!=",
        "parameters": [
          {
            "type": "variable",
            "variable": "base64FromWidget"
          },
          {
            "type": "literal",
            "value": "uploadCancelled"
          }
        ]
      },
      "targets": {
        "true": "a33ab595-4380-4e5e-973d-0256dc6b9921",
        "false": "627b8997-e5cd-49ca-bf3d-8a0ad395867b"
      }
    },
    {
      "type": "jump",
      "label": "627b8997-e5cd-49ca-bf3d-8a0ad395867b",
      "target": "be5f49f2-df41-4e2e-be4a-cce60984733b"
    },
    {
      "type": "jump",
      "label": "be5f49f2-df41-4e2e-be4a-cce60984733b",
      "target": "bbf5f5ec-6f69-439f-a1db-2349810deee4"
    },
    {
      "type": "jump",
      "label": "bbf5f5ec-6f69-439f-a1db-2349810deee4",
      "target": "120b1a28-1312-4450-8e9e-b368ef888e07"
    },
    {
      "type": "openForm",
      "label": "120b1a28-1312-4450-8e9e-b368ef888e07",
      "path": "FeedbackModule/ShareFeedback.page.xml",
      "params": {
        "name": "FeedbackModule/ShareFeedback.page.xml",
        "location": "modal",
        "resizable": true
      }
    },
    {
      "type": "return",
      "label": "8c4665a3-2efd-49d5-b4d1-b882c9c89813",
      "result": {
        "type": "literal",
        "value": null
      },
      "resultKind": "primitive"
    },
    {
      "type": "switch",
      "label": "a33ab595-4380-4e5e-973d-0256dc6b9921",
      "condition": {
        "type": "function",
        "name": "!=",
        "parameters": [
          {
            "type": "variable",
            "variable": "base64FromWidget"
          },
          {
            "type": "literal",
            "value": null
          }
        ]
      },
      "targets": {
        "true": "ce1eb8e0-bb72-4eed-8f4a-450a6374820d",
        "false": "0f037d33-496e-4654-9c51-ccce8a4b9aa0"
      }
    },
    {
      "type": "return",
      "label": "0f037d33-496e-4654-9c51-ccce8a4b9aa0",
      "result": {
        "type": "literal",
        "value": null
      },
      "resultKind": "primitive"
    },
    {
      "type": "javaScriptActionCall",
      "label": "ce1eb8e0-bb72-4eed-8f4a-450a6374820d",
      "action": () => require("C:/DEV/mendix/AIAppMobile/javascriptsource/feedbackmodule/actions/JS_isStrictMode").JS_isStrictMode,
      "outputVar": "isStrictMode",
      "parameters": []
    },
    {
      "type": "switch",
      "label": "c3f6de63-c56a-4076-8085-656be36d1836",
      "condition": {
        "type": "function",
        "name": "=",
        "parameters": [
          {
            "type": "variable",
            "variable": "isStrictMode"
          },
          {
            "type": "literal",
            "value": false
          }
        ]
      },
      "targets": {
        "true": "00cb9b6c-a831-46ae-bbeb-f5bd93563e89",
        "false": "f41cec57-bb02-4bf1-be77-adfb9738fedd"
      }
    },
    {
      "type": "jump",
      "label": "f41cec57-bb02-4bf1-be77-adfb9738fedd",
      "target": "936fdb15-0258-4353-a6d2-501c55be1381"
    },
    {
      "type": "javaScriptActionCall",
      "label": "936fdb15-0258-4353-a6d2-501c55be1381",
      "action": () => require("C:/DEV/mendix/AIAppMobile/javascriptsource/feedbackmodule/actions/JS_SetSingleLocalStorageObjectItem").JS_SetSingleLocalStorageObjectItem,
      "parameters": [
        {
          "kind": "primitive",
          "value": {
            "type": "constant",
            "name": "FeedbackModule.LocalStorageKey"
          }
        },
        {
          "kind": "primitive",
          "value": {
            "type": "variable",
            "variable": "base64FromWidget"
          }
        }
      ]
    },
    {
      "type": "jump",
      "label": "44341a3a-c298-43f2-a73f-d05af915b0ac",
      "target": "bbf5f5ec-6f69-439f-a1db-2349810deee4"
    },
    {
      "type": "jump",
      "label": "bbf5f5ec-6f69-439f-a1db-2349810deee4",
      "target": "120b1a28-1312-4450-8e9e-b368ef888e07"
    },
    {
      "type": "changeObject",
      "label": "00cb9b6c-a831-46ae-bbeb-f5bd93563e89",
      "inputVar": "Feedback",
      "member": "ImageB64",
      "value": {
        "type": "variable",
        "variable": "base64FromWidget"
      }
    },
    {
      "type": "commitObjects",
      "operationId": "4AkSmpmeolKcgea9+x61FA",
      "inputVar": "Feedback"
    },
    {
      "type": "jump",
      "label": "bbf5f5ec-6f69-439f-a1db-2349810deee4",
      "target": "120b1a28-1312-4450-8e9e-b368ef888e07"
    }
  ]
};
