import { addEnumerations, t } from "mendix";

export const FeedbackModule$ACT_Feedback_UploadImage = {
  "name": "FeedbackModule.ACT_Feedback_UploadImage",
  "useListParameterByReference": true,
  "instructions": [
    {
      "type": "setVariable",
      "label": "cb6ea9c5-b438-4c8d-8836-598e8399d4e3",
      "value": {
        "type": "literal",
        "value": ".gif,.png,.jpg,.jpeg"
      },
      "outputVar": "mimeTypes",
      "outputKind": "primitive"
    },
    {
      "type": "setVariable",
      "label": "835f364f-c9ce-4edc-9b2e-ec19f7c59363",
      "value": {
        "type": "literalNumeric",
        "value": "5"
      },
      "outputVar": "fileUploadSize",
      "outputKind": "primitive"
    },
    {
      "type": "javaScriptActionCall",
      "label": "024d3bb6-b7ae-48b1-820b-f17da43fec69",
      "action": () => require("C:/DEV/mendix/AIAppMobile/javascriptsource/feedbackmodule/actions/JS_UploadAndConvertToFileBlobURL").JS_UploadAndConvertToFileBlobURL,
      "outputVar": "fileBlobURL",
      "parameters": [
        {
          "kind": "primitive",
          "value": {
            "type": "variable",
            "variable": "mimeTypes"
          }
        },
        {
          "kind": "primitive",
          "value": {
            "type": "variable",
            "variable": "fileUploadSize"
          }
        }
      ]
    },
    {
      "type": "switch",
      "label": "71e8989b-904e-4a9f-b297-8cdd117ef268",
      "condition": {
        "type": "function",
        "name": "!=",
        "parameters": [
          {
            "type": "variable",
            "variable": "fileBlobURL"
          },
          {
            "type": "literal",
            "value": "uploadCancelled"
          }
        ]
      },
      "targets": {
        "true": "64b21f71-f9ee-4c76-a59d-94b23278b4e9",
        "false": "0ad85d1a-be55-4d63-bad9-640c98d255f9"
      }
    },
    {
      "type": "return",
      "label": "0ad85d1a-be55-4d63-bad9-640c98d255f9",
      "result": {
        "type": "literal",
        "value": null
      },
      "resultKind": "primitive"
    },
    {
      "type": "switch",
      "label": "64b21f71-f9ee-4c76-a59d-94b23278b4e9",
      "condition": {
        "type": "function",
        "name": "!=",
        "parameters": [
          {
            "type": "variable",
            "variable": "fileBlobURL"
          },
          {
            "type": "literal",
            "value": null
          }
        ]
      },
      "targets": {
        "false": "1525468b-713e-4e46-b650-c3096f8c1126",
        "true": "c8aad50b-a14c-464a-a8c2-729cda1a462d"
      }
    },
    {
      "type": "switch",
      "label": "c8aad50b-a14c-464a-a8c2-729cda1a462d",
      "condition": {
        "type": "function",
        "name": "!=",
        "parameters": [
          {
            "type": "variable",
            "variable": "fileBlobURL"
          },
          {
            "type": "literal",
            "value": "fileSizeNotAccepted"
          }
        ]
      },
      "targets": {
        "true": "3981f15c-d14d-4ae6-ae69-97cb60cf0e97",
        "false": "54ec8e3f-af99-4830-b73c-2836b14365a8"
      }
    },
    {
      "type": "showMessage",
      "label": "54ec8e3f-af99-4830-b73c-2836b14365a8",
      "messageType": "error",
      "message": t([
        {
          "type": "literal",
          "value": "Maximum image size allowed is 5MB."
        }
      ]),
      "blocking": true
    },
    {
      "type": "return",
      "label": "f597af36-f084-424a-bb05-6e50a9e1b70d",
      "result": {
        "type": "literal",
        "value": null
      },
      "resultKind": "primitive"
    },
    {
      "type": "switch",
      "label": "3981f15c-d14d-4ae6-ae69-97cb60cf0e97",
      "condition": {
        "type": "function",
        "name": "!=",
        "parameters": [
          {
            "type": "variable",
            "variable": "fileBlobURL"
          },
          {
            "type": "literal",
            "value": "fileTypeNotAccepted"
          }
        ]
      },
      "targets": {
        "false": "5ba00340-844a-4eb1-b931-f91461ec630a",
        "true": "df9e62ee-3d75-4eb3-b65f-1db50790a960"
      }
    },
    {
      "type": "closeForm",
      "label": "df9e62ee-3d75-4eb3-b65f-1db50790a960"
    },
    {
      "type": "javaScriptActionCall",
      "label": "7d30a97c-a68c-46aa-89a0-4fd90edadea9",
      "action": () => require("C:/DEV/mendix/AIAppMobile/javascriptsource/feedbackmodule/actions/JS_ToggleFeedbackAnnotateWidget").JS_ToggleFeedbackAnnotateWidget,
      "outputVar": "base64ImageFromWidget",
      "parameters": [
        {
          "kind": "primitive",
          "value": {
            "type": "variable",
            "variable": "fileBlobURL"
          }
        }
      ]
    },
    {
      "type": "changeObject",
      "label": "5f9c421e-dbb2-431e-adf2-f1c26c9b475f",
      "inputVar": "Feedback",
      "member": "ImageB64",
      "value": {
        "type": "variable",
        "variable": "base64ImageFromWidget"
      }
    },
    {
      "type": "commitObjects",
      "operationId": "ULOXVpptxlKki2XS8JeVQg",
      "inputVar": "Feedback"
    },
    {
      "type": "openForm",
      "label": "8d805256-3557-4b8c-916c-93e5d501b7dc",
      "path": "FeedbackModule/ShareFeedback.page.xml",
      "params": {
        "name": "FeedbackModule/ShareFeedback.page.xml",
        "location": "modal",
        "resizable": true
      }
    },
    {
      "type": "javaScriptActionCall",
      "label": "5c9f3c93-6b17-4937-85ac-95bdd5983f30",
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
      "type": "javaScriptActionCall",
      "label": "c2e567ac-ccf0-4012-bd12-af822bd1d335",
      "action": () => require("C:/DEV/mendix/AIAppMobile/javascriptsource/feedbackmodule/actions/JS_RevokeUploadedFileFromMemory").JS_RevokeUploadedFileFromMemory,
      "parameters": [
        {
          "kind": "primitive",
          "value": {
            "type": "variable",
            "variable": "fileBlobURL"
          }
        }
      ]
    },
    {
      "type": "return",
      "label": "0e00027e-a7a0-4b89-85e4-77fe8aeaf86d",
      "result": {
        "type": "literal",
        "value": null
      },
      "resultKind": "primitive"
    },
    {
      "type": "showMessage",
      "label": "5ba00340-844a-4eb1-b931-f91461ec630a",
      "messageType": "error",
      "message": t([
        {
          "type": "literal",
          "value": "Only images with format of .gif .jpg .jpeg .png are allowed"
        }
      ]),
      "blocking": true
    },
    {
      "type": "return",
      "label": "1414cab0-1c79-44f4-8a3d-b5f5f3de4e99",
      "result": {
        "type": "literal",
        "value": null
      },
      "resultKind": "primitive"
    },
    {
      "type": "showMessage",
      "label": "1525468b-713e-4e46-b650-c3096f8c1126",
      "messageType": "error",
      "message": t([
        {
          "type": "literal",
          "value": "Upload failed, please try again."
        }
      ]),
      "blocking": true
    },
    {
      "type": "return",
      "label": "071adafc-cf66-4995-9ceb-3d60c9fd701f",
      "result": {
        "type": "literal",
        "value": null
      },
      "resultKind": "primitive"
    }
  ]
};
