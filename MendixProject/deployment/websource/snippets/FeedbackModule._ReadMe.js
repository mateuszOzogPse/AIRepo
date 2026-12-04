import { createElement, useMemo } from "react";
const React = { createElement };

import { ExpressionProperty } from "mendix/ExpressionProperty";

import { Text } from "mendix/widgets/web/Text";
import { addEnumerations, asPluginWidgets, composeEditabilityExpressions, resolveWidgetExport, t } from "mendix";


const { $Text } = asPluginWidgets({ Text });

let counter = 0;
export function FeedbackModule$_ReadMe({ $$editability, $$readOnlyStyle, $$dataViewId, $$renderHorizontal, $$isNestedGrid, $$operationIds }) {
    const postfix = useMemo(() => counter++, []);
    return [
    <$Text key={`s.FeedbackModule._ReadMe.text1.${postfix}`}
        $widgetId={`s.FeedbackModule._ReadMe.text1.${postfix}`}
        class={"mx-name-text1"}
        caption={ExpressionProperty({
            "expression": { "expr": { "type": "literal", "value": "Mendix FeedBack Module" }, "args": {} }
        })}
        renderMode={"h2"} />,
    <$Text key={`s.FeedbackModule._ReadMe.text2.${postfix}`}
        $widgetId={`s.FeedbackModule._ReadMe.text2.${postfix}`}
        class={"mx-name-text2"}
        caption={ExpressionProperty({
            "expression": { "expr": { "type": "literal", "value": "For installation & configuration please refer to documentation\r\nhttps://docs.mendix.com/appstore/modules/mendix-feedback/" }, "args": {} }
        })}
        renderMode={"span"} />
]}
