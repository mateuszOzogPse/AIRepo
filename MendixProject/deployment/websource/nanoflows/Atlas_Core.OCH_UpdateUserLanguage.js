import { addEnumerations, t } from "mendix";

export const Atlas_Core$OCH_UpdateUserLanguage = {
  "name": "Atlas_Core.OCH_UpdateUserLanguage",
  "useListParameterByReference": true,
  "instructions": [
    {
      "type": "commitObjects",
      "label": "d994b34a-0a54-4679-b5f2-a3d0c5c61c5d",
      "operationId": "LufuINr9klKPlgocgnEbUA",
      "inputVar": "User"
    },
    {
      "type": "javaScriptActionCall",
      "label": "89bac268-c441-4570-95e3-7a226c65a47d",
      "action": () => require("C:/DEV/mendix/AIAppMobile/javascriptsource/atlas_core/actions/ReloadWithState").ReloadWithState,
      "parameters": []
    },
    {
      "type": "return",
      "label": "201fd912-71d5-450e-a598-5593429ea714",
      "result": {
        "type": "literal",
        "value": null
      },
      "resultKind": "primitive"
    }
  ]
};
