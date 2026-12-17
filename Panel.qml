import QtQuick
import Quickshell
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "ui"

Panel {
  id: root
  moduleName: "aeron-gh.github-watch"
  ipcTarget: "aeron-gh.github-watch"
  manageIpc: false

  readonly property color foreground: bar ? bar.foreground : Commons.Color.foreground
  readonly property string fontFamily: bar ? bar.fontFamily : Style.font.family

  implicitWidth: button.implicitWidth
  implicitHeight: button.implicitHeight

  Commons.Translations { id: strings; directory: Qt.resolvedUrl("i18n") }

  Service {
    id: watch
    settings: root.settings
  }

  ShellIpc {
    target: root.ipcTarget
    function open(): void { root.open() }
    function close(): void { root.close() }
    function toggle(): void { root.toggle() }
    function refresh(): string { return watch.refresh(false) }
    function forceRefresh(): string { return watch.refresh(true) }
    function status(): string { return watch.statusJson() }
  }

  BarIconButton {
    id: button
    anchors.fill: parent
    bar: root.bar
    text: "\uf09b"
    tooltipText: ""
    onPressed: function(buttonCode) { root.toggle() }
  }

  KeyboardPanel {
    id: panel
    anchorItem: button
    owner: root
    bar: root.bar
    open: root.opened
    focusTarget: panel.loadedContent
    contentWidth: panel.fittedContentWidth(Style.space(560))
    contentHeight: panel.fittedContentHeight(panel.loadedContentHeight, Style.space(600))

    content: PanelKeyCatcher {
      implicitHeight: title.implicitHeight + Style.space(24)
      anchors.fill: parent
      onCloseRequested: root.close()

      PlainText {
        id: title
        x: Style.space(12)
        y: Style.space(12)
        text: strings.t("panel.title")
        color: root.foreground
        font.family: root.fontFamily
      }
    }
  }
}
