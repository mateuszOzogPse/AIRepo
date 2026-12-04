import { addEnumerations, t } from "mendix";

export const FeedbackModule$ACT_Feedback_ClearImage = {
  "name": "FeedbackModule.ACT_Feedback_ClearImage",
  "useListParameterByReference": true,
  "instructions": [
    {
      "type": "changeObject",
      "label": "d727a0e2-fba7-4a50-bc77-bd2b2cca7211",
      "inputVar": "Feedback",
      "member": "ImageB64",
      "value": {
        "type": "literal",
        "value": null
      }
    },
    {
      "type": "javaScriptActionCall",
      "label": "17edf37f-c2f3-4827-a617-43f85015875c",
      "action": () => require("C:/DEV/mendix/AIAppMobile/javascriptsource/feedbackmodule/actions/JS_SetFeedbackStorageObject").JS_SetFeedbackStorageObject,
      "parameters": [
        {
          "kind": "primitive",
          "value": {
            "type": "constant",
            "name": "FeedbackModule.LocalStorageKey"
          }
        },
        {
          "kind": "object",
          "value": {
            "type": "variable",
            "variable": "Feedback"
          }
        }
      ]
    },
    {
      "type": "return",
      "label": "2dc9c012-16bc-454c-89a7-feb5faf967d0",
      "result": {
        "type": "literal",
        "value": null
      },
      "resultKind": "primitive"
    }
  ]
};
