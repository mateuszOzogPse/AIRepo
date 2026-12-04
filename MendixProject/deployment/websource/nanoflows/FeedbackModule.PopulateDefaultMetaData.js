import { addEnumerations, t } from "mendix";

export const FeedbackModule$PopulateDefaultMetaData = {
  "name": "FeedbackModule.PopulateDefaultMetaData",
  "useListParameterByReference": true,
  "instructions": [
    {
      "type": "javaScriptActionCall",
      "label": "04e736ad-640c-4f33-9099-96521097d51c",
      "action": () => require("C:/DEV/mendix/AIAppMobile/javascriptsource/feedbackmodule/actions/JS_PopulateFeedbackMetadata").JS_PopulateFeedbackMetadata,
      "parameters": [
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
      "type": "javaScriptActionCall",
      "label": "a04dbc40-23fb-4765-ae45-af6e62b96c66",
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
      "label": "7d51e43a-8ce3-4461-ba63-4eaf9575a893",
      "result": {
        "type": "literal",
        "value": null
      },
      "resultKind": "primitive"
    }
  ]
};
