import { createElement, useMemo } from "react";
const React = { createElement };

import { AssociationProperty } from "mendix/AssociationProperty";
import { DatabaseObjectListProperty } from "mendix/DatabaseObjectListProperty";
import { DerivedUniqueIdProperty } from "mendix/DerivedUniqueIdProperty";
import { ExpressionProperty } from "mendix/ExpressionProperty";
import { ListAttributeProperty } from "mendix/ListAttributeProperty";
import { MicroflowObjectProperty } from "mendix/MicroflowObjectProperty";
import { TextProperty } from "mendix/TextProperty";
import { ValidationProperty } from "mendix/ValidationProperty";

import * as ComboboxWidgetModule from "C:/DEV/mendix/AIAppMobile/deployment/websource/widgets/com/mendix/widget/web/combobox/Combobox.mjs";
const Combobox = resolveWidgetExport(ComboboxWidgetModule, "Combobox");
import "C:/DEV/mendix/AIAppMobile/deployment/websource/widgets/com/mendix/widget/web/combobox/Combobox.css";
import { DataView } from "mendix/widgets/web/DataView";
import { FormGroup } from "mendix/widgets/web/FormGroup";
import { addEnumerations, asPluginWidgets, composeEditabilityExpressions, resolveWidgetExport, t } from "mendix";

import { Atlas_Core$OCH_UpdateUserLanguage } from "../nanoflows/Atlas_Core.OCH_UpdateUserLanguage.js";

const { $DataView, $FormGroup, $Combobox } = asPluginWidgets({ DataView, FormGroup, Combobox });

let counter = 0;
export function Atlas_Core$LanguageSelectorWidget({ $$editability, $$readOnlyStyle, $$dataViewId, $$renderHorizontal, $$isNestedGrid, $$operationIds }) {
    const postfix = useMemo(() => counter++, []);
    return [
    <$DataView key={`s.Atlas_Core.LanguageSelectorWidget.dataView1.${postfix}`}
        $widgetId={`s.Atlas_Core.LanguageSelectorWidget.dataView1.${postfix}`}
        class={"mx-name-dataView1 form-horizontal"}
        object={MicroflowObjectProperty({
            "dataSourceId": `s.3.${postfix}`,
            "editable": true,
            "operationId": $$operationIds['95f94ec18cc94d50803fc2147c7cd114'],
            "argMap": {}
        })}
        emptyMessage={TextProperty({
            "value": ""
        })}
        body={[
            <$FormGroup key={`s.Atlas_Core.LanguageSelectorWidget.comboBox1$formGroup.${postfix}`}
                $widgetId={`s.Atlas_Core.LanguageSelectorWidget.comboBox1$formGroup.${postfix}`}
                class={"mx-name-comboBox1 language-selector hide-bg"}
                style={{
                    "--cb-text-color": "var(--font-color-contrast)"
                }}
                control={[
                    <$Combobox key={`s.Atlas_Core.LanguageSelectorWidget.comboBox1.${postfix}`}
                        $widgetId={`s.Atlas_Core.LanguageSelectorWidget.comboBox1.${postfix}`}
                        source={"context"}
                        optionsSourceType={"association"}
                        optionsSourceAssociationCaptionType={"attribute"}
                        optionsSourceDatabaseCaptionType={"attribute"}
                        optionsSourceAssociationCaptionAttribute={ListAttributeProperty({
                            "path": "",
                            "entity": "System.Language",
                            "attribute": "Description",
                            "attributeType": "String",
                            "sortable": true,
                            "filterable": true,
                            "dataSourceId": `s.0.${postfix}`,
                            "isList": false
                        })}
                        attributeAssociation={AssociationProperty({
                            "type": "Reference",
                            "entity": "System.User",
                            "path": "",
                            "attribute": "System.User_Language",
                            "endpointEntity": "System.Language",
                            "selectableObjectsId": `s.0.${postfix}`,
                            "scope": `s.Atlas_Core.LanguageSelectorWidget.dataView1.${postfix}`,
                            "onChange": { "type": "callNanoflow", "argMap": { "User": { "widget": `s.Atlas_Core.LanguageSelectorWidget.dataView1.${postfix}`, "source": "object" } }, "config": { "nanoflow": () => Atlas_Core$OCH_UpdateUserLanguage }, "disabledDuringExecution": false },
                            "isEditable": $$editability
                        })}
                        optionsSourceAssociationDataSource={DatabaseObjectListProperty({
                            "dataSourceId": `s.0.${postfix}`,
                            "entity": "System.Language",
                            "scope": `s.Atlas_Core.LanguageSelectorWidget.dataView1.${postfix}`,
                            "operationId": $$operationIds['36b1f626886d43eeb1a6fcc514efb0fb'],
                            "sort": []
                        })}
                        optionsSourceStaticDataSource={[]}
                        emptyOptionText={ExpressionProperty({
                            "expression": { "expr": { "type": "literal", "value": "" }, "args": {} }
                        })}
                        noOptionsText={ExpressionProperty({
                            "expression": { "expr": { "type": "literal", "value": "" }, "args": {} }
                        })}
                        clearable={false}
                        optionsSourceAssociationCustomContentType={"no"}
                        optionsSourceDatabaseCustomContentType={"no"}
                        staticDataSourceCustomContentType={"no"}
                        showFooter={false}
                        selectionMethod={"checkbox"}
                        selectedItemsStyle={"text"}
                        selectAllButton={false}
                        selectAllButtonCaption={ExpressionProperty({
                            "expression": { "expr": { "type": "literal", "value": "Select all" }, "args": {} }
                        })}
                        customEditability={"default"}
                        customEditabilityExpression={ExpressionProperty({
                            "expression": { "expr": { "type": "literal", "value": false }, "args": {} }
                        })}
                        readOnlyStyle={"text"}
                        ariaRequired={ExpressionProperty({
                            "expression": { "expr": { "type": "literal", "value": false }, "args": {} }
                        })}
                        ariaLabel={ExpressionProperty({
                            "expression": { "expr": { "type": "literal", "value": "Combo box" }, "args": {} }
                        })}
                        clearButtonAriaLabel={ExpressionProperty({
                            "expression": { "expr": { "type": "literal", "value": "Clear selection" }, "args": {} }
                        })}
                        removeValueAriaLabel={ExpressionProperty({
                            "expression": { "expr": { "type": "literal", "value": "Remove value" }, "args": {} }
                        })}
                        a11ySelectedValue={ExpressionProperty({
                            "expression": { "expr": { "type": "literal", "value": "Selected value:" }, "args": {} }
                        })}
                        a11yOptionsAvailable={ExpressionProperty({
                            "expression": { "expr": { "type": "literal", "value": "Number of options available:" }, "args": {} }
                        })}
                        a11yInstructions={ExpressionProperty({
                            "expression": { "expr": { "type": "literal", "value": "Use up and down arrow keys to navigate. Press Enter or Space Bar keys to select." }, "args": {} }
                        })}
                        lazyLoading={true}
                        loadingType={"spinner"}
                        selectedItemsSorting={"none"}
                        filterType={"none"}
                        filterInputDebounceInterval={200}
                        id={DerivedUniqueIdProperty({
                            "widgetId": `s.Atlas_Core.LanguageSelectorWidget.comboBox1.${postfix}`
                        })} />
                ]}
                width={3}
                orientation={"vertical"}
                hasError={ValidationProperty({
                    "inputWidgetId": `s.Atlas_Core.LanguageSelectorWidget.comboBox1.${postfix}`
                })} />
        ]}
        hideFooter={false} />
]}
