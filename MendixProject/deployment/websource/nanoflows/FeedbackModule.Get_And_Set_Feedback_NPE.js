import { addEnumerations, t } from "mendix";

export const FeedbackModule$Get_And_Set_Feedback_NPE = {
  "name": "FeedbackModule.Get_And_Set_Feedback_NPE",
  "useListParameterByReference": true,
  "instructions": [
    {
      "type": "javaScriptActionCall",
      "label": "1c290d61-0d99-4e7d-90f2-e8cbaa10e0c5",
      "action": () => require("C:/DEV/mendix/AIAppMobile/javascriptsource/feedbackmodule/actions/JS_GetSingleStringLocalStorageObjectItem").JS_GetSingleStringLocalStorageObjectItem,
      "outputVar": "AppID",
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
            "value": "AppID"
          }
        }
      ]
    },
    {
      "type": "javaScriptActionCall",
      "label": "59704e04-0074-4752-8ab3-80131e00ad09",
      "action": () => require("C:/DEV/mendix/AIAppMobile/javascriptsource/feedbackmodule/actions/JS_GetSingleStringLocalStorageObjectItem").JS_GetSingleStringLocalStorageObjectItem,
      "outputVar": "Subject",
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
            "value": "Subject"
          }
        }
      ]
    },
    {
      "type": "javaScriptActionCall",
      "label": "749aac53-5389-43b1-8e4d-2929d5e95d37",
      "action": () => require("C:/DEV/mendix/AIAppMobile/javascriptsource/feedbackmodule/actions/JS_GetSingleStringLocalStorageObjectItem").JS_GetSingleStringLocalStorageObjectItem,
      "outputVar": "Description",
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
            "value": "Description"
          }
        }
      ]
    },
    {
      "type": "javaScriptActionCall",
      "label": "7a22ac0a-cb2a-4d2a-84c8-82c4f6434227",
      "action": () => require("C:/DEV/mendix/AIAppMobile/javascriptsource/feedbackmodule/actions/JS_GetSingleStringLocalStorageObjectItem").JS_GetSingleStringLocalStorageObjectItem,
      "outputVar": "SubmitterUUID",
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
            "value": "SubmitterUUID"
          }
        }
      ]
    },
    {
      "type": "javaScriptActionCall",
      "label": "aebe3cec-2b3e-4c0a-b8e6-badb283795f5",
      "action": () => require("C:/DEV/mendix/AIAppMobile/javascriptsource/feedbackmodule/actions/JS_GetSingleStringLocalStorageObjectItem").JS_GetSingleStringLocalStorageObjectItem,
      "outputVar": "SubmitterEmail",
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
            "value": "SubmitterEmail"
          }
        }
      ]
    },
    {
      "type": "javaScriptActionCall",
      "label": "2bb74151-5605-403c-b99e-a0edbd584a4f",
      "action": () => require("C:/DEV/mendix/AIAppMobile/javascriptsource/feedbackmodule/actions/JS_GetSingleStringLocalStorageObjectItem").JS_GetSingleStringLocalStorageObjectItem,
      "outputVar": "SubmitterDisplayName",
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
            "value": "SubmitterDisplayName"
          }
        }
      ]
    },
    {
      "type": "javaScriptActionCall",
      "label": "f05830d1-fd87-415d-8c71-97a5a5c1cfa3",
      "action": () => require("C:/DEV/mendix/AIAppMobile/javascriptsource/feedbackmodule/actions/JS_GetSingleStringLocalStorageObjectItem").JS_GetSingleStringLocalStorageObjectItem,
      "outputVar": "ImageB64",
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
            "value": "ImageB64"
          }
        }
      ]
    },
    {
      "type": "javaScriptActionCall",
      "label": "e7be15f4-d42b-4cff-9cb7-d9539decd356",
      "action": () => require("C:/DEV/mendix/AIAppMobile/javascriptsource/feedbackmodule/actions/JS_GetShowEmailBooleanLocalStorageObjectItem").JS_GetShowEmailBooleanLocalStorageObjectItem,
      "outputVar": "_showEmail",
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
            "value": "_showEmail"
          }
        }
      ]
    },
    {
      "type": "createObject",
      "label": "7069e509-cb7b-4240-aa61-9754dfcf80cf",
      "objectType": "FeedbackModule.Feedback",
      "outputVar": "NewFeedback"
    },
    {
      "type": "changeObject",
      "inputVar": "NewFeedback",
      "member": "AppID",
      "value": {
        "type": "variable",
        "variable": "AppID"
      }
    },
    {
      "type": "changeObject",
      "inputVar": "NewFeedback",
      "member": "Subject",
      "value": {
        "type": "variable",
        "variable": "Subject"
      }
    },
    {
      "type": "changeObject",
      "inputVar": "NewFeedback",
      "member": "Description",
      "value": {
        "type": "variable",
        "variable": "Description"
      }
    },
    {
      "type": "changeObject",
      "inputVar": "NewFeedback",
      "member": "SubmitterUUID",
      "value": {
        "type": "variable",
        "variable": "SubmitterUUID"
      }
    },
    {
      "type": "changeObject",
      "inputVar": "NewFeedback",
      "member": "SubmitterEmail",
      "value": {
        "type": "variable",
        "variable": "SubmitterEmail"
      }
    },
    {
      "type": "changeObject",
      "inputVar": "NewFeedback",
      "member": "SubmitterDisplayName",
      "value": {
        "type": "variable",
        "variable": "SubmitterDisplayName"
      }
    },
    {
      "type": "changeObject",
      "inputVar": "NewFeedback",
      "member": "ImageB64",
      "value": {
        "type": "variable",
        "variable": "ImageB64"
      }
    },
    {
      "type": "changeObject",
      "inputVar": "NewFeedback",
      "member": "_showEmail",
      "value": {
        "type": "variable",
        "variable": "_showEmail"
      }
    },
    {
      "type": "return",
      "label": "b8eee148-83ce-4f6a-8753-ffb5fab0c952",
      "result": {
        "type": "variable",
        "variable": "NewFeedback"
      },
      "resultKind": "object"
    }
  ]
};
