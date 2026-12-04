import { addEnumerations, t } from "mendix";
import { FeedbackModule$SUB_Feedback_GetOrCreate } from "./FeedbackModule.SUB_Feedback_GetOrCreate.js";
import { FeedbackModule$PopulateDefaultMetaData } from "./FeedbackModule.PopulateDefaultMetaData.js";

export const FeedbackModule$DS_Feedback_Populate = {
  "name": "FeedbackModule.DS_Feedback_Populate",
  "useListParameterByReference": true,
  "instructions": [
    {
      "type": "nanoflowCall",
      "label": "a7330842-7f20-4bbf-bacc-57977294cd2c",
      "flow": () => FeedbackModule$SUB_Feedback_GetOrCreate,
      "parameters": [],
      "outputVar": "Feedback"
    },
    {
      "type": "microflowCall",
      "label": "8b948064-51fd-49cc-887d-da97ab894242",
      "operationId": "EZVLTKTj11uH7Fa8Fk/Efg",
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
      "type": "nanoflowCall",
      "label": "bd9eca6c-ca39-461d-8821-6792ecebc375",
      "flow": () => FeedbackModule$PopulateDefaultMetaData,
      "parameters": [
        {
          "name": "Feedback",
          "value": {
            "type": "variable",
            "variable": "Feedback"
          },
          "kind": "object"
        },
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
      "type": "javaScriptActionCall",
      "label": "22437486-6d20-4e9c-a5a5-8cdcd68b850b",
      "action": () => require("C:/DEV/mendix/AIAppMobile/javascriptsource/feedbackmodule/actions/JS_Recalculate_MendixModal_Error_PopUp_Zindex").JS_Recalculate_MendixModal_Error_PopUp_Zindex,
      "parameters": []
    },
    {
      "type": "return",
      "label": "0d2a7150-c069-41e6-b294-6f5730beaa44",
      "result": {
        "type": "variable",
        "variable": "Feedback"
      },
      "resultKind": "object"
    }
  ]
};
