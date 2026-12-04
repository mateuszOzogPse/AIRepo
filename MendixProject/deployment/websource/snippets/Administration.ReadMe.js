import { createElement, useMemo } from "react";
const React = { createElement };

import { ExpressionProperty } from "mendix/ExpressionProperty";

import { Text } from "mendix/widgets/web/Text";
import { addEnumerations, asPluginWidgets, composeEditabilityExpressions, resolveWidgetExport, t } from "mendix";


const { $Text } = asPluginWidgets({ Text });

let counter = 0;
export function Administration$ReadMe({ $$editability, $$readOnlyStyle, $$dataViewId, $$renderHorizontal, $$isNestedGrid, $$operationIds }) {
    const postfix = useMemo(() => counter++, []);
    return [
    <$Text key={`s.Administration.ReadMe.text1.${postfix}`}
        $widgetId={`s.Administration.ReadMe.text1.${postfix}`}
        class={"mx-name-text1"}
        caption={ExpressionProperty({
            "expression": { "expr": { "type": "literal", "value": "This module contains administration functionalities to manage local accounts and to see app statistics like runtime information, sessions and scheduled events." }, "args": {} }
        })}
        renderMode={"span"} />
]}
