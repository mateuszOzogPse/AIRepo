import { createElement } from "react";
const React = { createElement };

import { ActionProperty } from "mendix/ActionProperty";
import { ExpressionProperty } from "mendix/ExpressionProperty";
import { PlaceholderProperty } from "mendix/PlaceholderProperty";
import { TextProperty } from "mendix/TextProperty";
import { WebIconProperty } from "mendix/WebIconProperty";
import { WebStaticImageProperty } from "mendix/WebStaticImageProperty";

import { Container } from "mendix/widgets/web/Container";
import { Div } from "mendix/widgets/web/Div";
import { Fragment } from "mendix/widgets/web/Fragment";
import * as ImageWidgetModule from "C:/DEV/mendix/AIAppMobile/deployment/websource/widgets/com/mendix/widget/web/image/Image.mjs";
const Image = resolveWidgetExport(ImageWidgetModule, "Image");
import "C:/DEV/mendix/AIAppMobile/deployment/websource/widgets/com/mendix/widget/web/image/Image.css";
import { NavigationTree } from "mendix/widgets/web/NavigationTree";
import { Placeholder } from "mendix/widgets/web/Placeholder";
import { ScrollContainer } from "mendix/widgets/web/ScrollContainer";
import { SidebarToggle } from "mendix/widgets/web/SidebarToggle";
import { addEnumerations, asPluginWidgets, composeEditabilityExpressions, resolveWidgetExport, t } from "mendix";

import { Atlas_Core$FeedbackWidget } from "../snippets/Atlas_Core.FeedbackWidget.js";
import { Atlas_Core$LanguageSelectorWidget } from "../snippets/Atlas_Core.LanguageSelectorWidget.js";

const { $ScrollContainer, $Fragment, $Div, $Container, $SidebarToggle, $Image, $NavigationTree, $Placeholder } = asPluginWidgets({ ScrollContainer, Fragment, Div, Container, SidebarToggle, Image, NavigationTree, Placeholder });

const region$Main = [
    <$ScrollContainer key={"l.Atlas_Core.Atlas_Default.layoutContainer"}
        $widgetId={"l.Atlas_Core.Atlas_Default.layoutContainer"}
        class={"mx-name-layoutContainer"}
        scrollPerRegion={true}
        layoutMode={"headline"}
        top={{
            "enabled": true,
            "content": [
                <$Fragment key={"l.Atlas_Core.Atlas_Default.snippetCall1"}
                    $widgetId={"l.Atlas_Core.Atlas_Default.snippetCall1"}
                    content={<Atlas_Core$FeedbackWidget $$operationIds={{}} />} />,
                <$Div key={"l.Atlas_Core.Atlas_Default.layoutGrid1"}
                    $widgetId={"l.Atlas_Core.Atlas_Default.layoutGrid1"}
                    class={"mx-name-layoutGrid1 mx-layoutgrid mx-layoutgrid-fluid container-fluid"}
                    content={[
                        <$Div key={"l.Atlas_Core.Atlas_Default.layoutGrid1$row0"}
                            $widgetId={"l.Atlas_Core.Atlas_Default.layoutGrid1$row0"}
                            class={"row"}
                            content={[
                                <$Div key={"l.Atlas_Core.Atlas_Default.layoutGrid1$row0$column0"}
                                    $widgetId={"l.Atlas_Core.Atlas_Default.layoutGrid1$row0$column0"}
                                    class={"col-lg-12 col-md-12 col-12"}
                                    content={[
                                        <$Container key={"l.Atlas_Core.Atlas_Default.container1"}
                                            $widgetId={"l.Atlas_Core.Atlas_Default.container1"}
                                            class={"mx-name-container1 topbar-content"}
                                            renderMode={"div"}
                                            content={[
                                                <$SidebarToggle key={"l.Atlas_Core.Atlas_Default.sidebarToggle3"}
                                                    $widgetId={"l.Atlas_Core.Atlas_Default.sidebarToggle3"}
                                                    buttonId={"l.Atlas_Core.Atlas_Default.sidebarToggle3"}
                                                    renderType={"button"}
                                                    buttonClass={"btn-primary"}
                                                    caption={ExpressionProperty({
                                                        "expression": { "expr": { "type": "literal", "value": "" }, "args": {} }
                                                    })}
                                                    tooltip={TextProperty({
                                                        "value": "Toggle Menu"
                                                    })}
                                                    icon={WebIconProperty({
                                                        "icon": { "type": "icon", "iconClass": "mx-icon-filled mx-icon-navigation-menu" }
                                                    })}
                                                    class={"mx-name-sidebarToggle3 toggle-btn"} />,
                                                <$Div key={"l.Atlas_Core.Atlas_Default.layoutGrid2"}
                                                    $widgetId={"l.Atlas_Core.Atlas_Default.layoutGrid2"}
                                                    class={"mx-name-layoutGrid2 mx-layoutgrid mx-layoutgrid-fluid navbar-brand"}
                                                    content={[
                                                        <$Div key={"l.Atlas_Core.Atlas_Default.layoutGrid2$row0"}
                                                            $widgetId={"l.Atlas_Core.Atlas_Default.layoutGrid2$row0"}
                                                            class={"row align-children-center"}
                                                            content={[
                                                                <$Div key={"l.Atlas_Core.Atlas_Default.layoutGrid2$row0$column0"}
                                                                    $widgetId={"l.Atlas_Core.Atlas_Default.layoutGrid2$row0$column0"}
                                                                    class={"col-lg col-md col"}
                                                                    content={[
                                                                        <$Image key={"l.Atlas_Core.Atlas_Default.staticImage1"}
                                                                            $widgetId={"l.Atlas_Core.Atlas_Default.staticImage1"}
                                                                            datasource={"image"}
                                                                            imageObject={WebStaticImageProperty({
                                                                                "image": { "uri": "img/Atlas_Core$Layout$logo.svg" }
                                                                            })}
                                                                            imageUrl={ExpressionProperty({
                                                                                "expression": { "expr": { "type": "literal", "value": "" }, "args": {} }
                                                                            })}
                                                                            isBackgroundImage={false}
                                                                            onClickType={"action"}
                                                                            alternativeText={ExpressionProperty({
                                                                                "expression": { "expr": { "type": "literal", "value": "" }, "args": {} }
                                                                            })}
                                                                            widthUnit={"auto"}
                                                                            width={100}
                                                                            heightUnit={"auto"}
                                                                            height={100}
                                                                            iconSize={14}
                                                                            displayAs={"fullImage"}
                                                                            responsive={false}
                                                                            minHeightUnit={"none"}
                                                                            minHeight={0}
                                                                            maxHeightUnit={"pixels"}
                                                                            maxHeight={250}
                                                                            class={"mx-name-staticImage1"} />
                                                                    ]} />,
                                                                <$Div key={"l.Atlas_Core.Atlas_Default.layoutGrid2$row0$column1"}
                                                                    $widgetId={"l.Atlas_Core.Atlas_Default.layoutGrid2$row0$column1"}
                                                                    class={"col-lg-auto col-md-auto col-auto align-self-center"}
                                                                    content={[
                                                                        <$Fragment key={"l.Atlas_Core.Atlas_Default.snippetCall2"}
                                                                            $widgetId={"l.Atlas_Core.Atlas_Default.snippetCall2"}
                                                                            content={<Atlas_Core$LanguageSelectorWidget $$operationIds={{"95f94ec18cc94d50803fc2147c7cd114":"7tQZ5l7yfFuGjhaMAN5Dtw","36b1f626886d43eeb1a6fcc514efb0fb":"c/VMG3V2x16HjOEX6nbMbg"}} $$isNestedGrid="true" />} />
                                                                    ]} />
                                                            ]} />
                                                    ]} />
                                            ]}
                                            ariaHidden={false} />
                                    ]} />
                            ]} />
                    ]} />
            ],
            "sizeMode": "auto",
            "class": "region-topbar"
        }}
        bottom={{
            "enabled": false
        }}
        left={{
            "enabled": true,
            "content": [
                <$NavigationTree key={"l.Atlas_Core.Atlas_Default.navigationTree3"}
                    $widgetId={"l.Atlas_Core.Atlas_Default.navigationTree3"}
                    class={"mx-name-navigationTree3"}
                    menu={[
                        {
                            "caption": TextProperty({
                                "value": "Home"
                            }),
                            "icon": WebIconProperty({
                                "icon": { "type": "glyph", "iconClass": "glyphicon-home" }
                            }),
                            "action": ActionProperty({
                                "action": { "type": "openPage", "argMap": {}, "config": { "name": "NativeMobile/Home_Web.page.xml", "location": "content" }, "disabledDuringExecution": false },
                                "skipClientValidation": true
                            })
                        }
                    ]} />
            ],
            "sizeMode": "pixels",
            "sizeValue": 232,
            "class": "region-sidebar",
            "toggleMode": "shrink",
            "initiallyOpen": false
        }}
        right={{
            "enabled": false
        }}
        center={{
            "content": [
                <$Placeholder key={"l.Atlas_Core.Atlas_Default.Main"}
                    $widgetId={"l.Atlas_Core.Atlas_Default.Main"}
                    content={PlaceholderProperty({
                        "id": "Atlas_Core.Atlas_Default.Main"
                    })} />
            ],
            "class": "region-content"
        }} />
];

export const content = {
    "Main": region$Main,
};
