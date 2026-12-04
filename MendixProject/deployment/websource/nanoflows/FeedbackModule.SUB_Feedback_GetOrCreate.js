import { addEnumerations, t } from "mendix";
import { FeedbackModule$Get_And_Set_Feedback_NPE } from "./FeedbackModule.Get_And_Set_Feedback_NPE.js";

export const FeedbackModule$SUB_Feedback_GetOrCreate = {
  "name": "FeedbackModule.SUB_Feedback_GetOrCreate",
  "useListParameterByReference": true,
  "instructions": [
    {
      "type": "javaScriptActionCall",
      "label": "c9161028-1182-4494-9045-e35ad6224c93",
      "action": () => require("C:/DEV/mendix/AIAppMobile/javascriptsource/feedbackmodule/actions/JS_isStrictMode").JS_isStrictMode,
      "outputVar": "isStrictMode",
      "parameters": []
    },
    {
      "type": "switch",
      "label": "fb713752-1bf0-4193-a230-77428e7ebfa8",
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
        "false": "93bbd798-8c41-4501-aacb-3deb1a08e18b",
        "true": "753e11c8-abdf-48f7-835d-d5e3bd3545e5"
      }
    },
    {
      "type": "tryCatch",
      "label": "753e11c8-abdf-48f7-835d-d5e3bd3545e5",
      "catchTarget": "6d9e1d0d-6732-498e-9c88-75cd7fe1afee",
      "body": [
        {
          "type": "javaScriptActionCall",
          "action": () => require("C:/DEV/mendix/AIAppMobile/javascriptsource/feedbackmodule/actions/JS_GetFeedbackStorageObject").JS_GetFeedbackStorageObject,
          "outputVar": "LocalFeedback",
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
                "type": "literal",
                "value": "FeedbackModule.Feedback"
              }
            }
          ]
        },
        {
          "type": "return",
          "result": {
            "type": "literal",
            "value": true
          },
          "resultKind": "primitive"
        }
      ]
    },
    {
      "type": "switch",
      "label": "ef7e3382-f12f-43f4-8b18-8e332b52eda4",
      "condition": {
        "type": "function",
        "name": "!=",
        "parameters": [
          {
            "type": "variable",
            "variable": "LocalFeedback"
          },
          {
            "type": "literal",
            "value": null
          }
        ]
      },
      "targets": {
        "false": "053c6b12-dba0-4623-9f8b-7d30bdcc3e20",
        "true": "3e208dad-5a7f-403d-8cee-6c0effa21663"
      }
    },
    {
      "type": "return",
      "label": "3e208dad-5a7f-403d-8cee-6c0effa21663",
      "result": {
        "type": "variable",
        "variable": "LocalFeedback"
      },
      "resultKind": "object"
    },
    {
      "type": "jump",
      "label": "053c6b12-dba0-4623-9f8b-7d30bdcc3e20",
      "target": "3cb88a5b-d04b-4395-9070-171890cf60b6"
    },
    {
      "type": "createObject",
      "label": "3cb88a5b-d04b-4395-9070-171890cf60b6",
      "objectType": "FeedbackModule.Feedback",
      "outputVar": "NewFeedback"
    },
    {
      "type": "return",
      "label": "e6bbb406-272e-4557-b679-79d1791be34a",
      "result": {
        "type": "variable",
        "variable": "NewFeedback"
      },
      "resultKind": "object"
    },
    {
      "type": "jump",
      "label": "6d9e1d0d-6732-498e-9c88-75cd7fe1afee",
      "target": "053c6b12-dba0-4623-9f8b-7d30bdcc3e20"
    },
    {
      "type": "jump",
      "label": "053c6b12-dba0-4623-9f8b-7d30bdcc3e20",
      "target": "3cb88a5b-d04b-4395-9070-171890cf60b6"
    },
    {
      "type": "jump",
      "label": "93bbd798-8c41-4501-aacb-3deb1a08e18b",
      "target": "bfb13af9-6480-4fce-b255-5b259458bc00"
    },
    {
      "type": "nanoflowCall",
      "label": "bfb13af9-6480-4fce-b255-5b259458bc00",
      "flow": () => FeedbackModule$Get_And_Set_Feedback_NPE,
      "parameters": [],
      "outputVar": "StrictModeFeedback"
    },
    {
      "type": "return",
      "label": "8b8e8522-e4f1-424f-967b-3b0327eef747",
      "result": {
        "type": "variable",
        "variable": "StrictModeFeedback"
      },
      "resultKind": "object"
    }
  ]
};
