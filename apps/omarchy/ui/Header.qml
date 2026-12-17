import QtQuick
import qs.Commons
import qs.Commons as Commons
import qs.Ui

// Title, data age, window switch, Mark seen and Refresh.
Item {
  id: header

  property var strings: null
  property color foreground: Commons.Color.foreground
  property color dim: Commons.Color.muted
  property string fontFamily: Style.font.family
  property string windowKey: "7d"
  property string updatedText: ""
  property bool busy: false
  property int waitSeconds: 0
  property bool paused: false

  signal windowPicked(string value)
  signal refreshClicked(bool force)
  signal markSeenClicked()

  implicitHeight: Math.max(titleColumn.implicitHeight, controls.implicitHeight)

  Column {
    id: titleColumn
    anchors.left: parent.left
    anchors.verticalCenter: parent.verticalCenter

    PlainText {
      text: header.strings ? header.strings.t("panel.title") : ""
      color: header.foreground
      font.family: header.fontFamily
      font.pixelSize: Style.font.body
      font.bold: true
    }

    PlainText {
      text: header.updatedText
      visible: text !== ""
      color: header.dim
      font.family: header.fontFamily
      font.pixelSize: Style.font.bodySmall
    }
  }

  Row {
    id: controls
    anchors.right: parent.right
    anchors.verticalCenter: parent.verticalCenter
    spacing: Style.space(8)

    ButtonGroup {
      focusable: false
      fontFamily: header.fontFamily
      options: header.strings ? [
        { value: "24h", label: header.strings.t("window.24h") },
        { value: "7d", label: header.strings.t("window.7d") }
      ] : []
      value: header.windowKey
      onChanged: function(value) { header.windowPicked(value) }
    }

    Button {
      text: header.strings ? header.strings.t("button.markSeen") : ""
      fontFamily: header.fontFamily
      bordered: true
      onClicked: header.markSeenClicked()
    }

    Button {
      readonly property bool blocked: header.busy || header.waitSeconds > 0
      text: !header.strings ? "" : header.busy ? header.strings.t("button.refreshing")
        : header.waitSeconds > 0 ? header.strings.t("button.refreshIn").arg(header.waitSeconds)
        : header.strings.t("button.refresh")
      tooltipText: header.strings ? header.strings.t("button.refreshTip") : ""
      fontFamily: header.fontFamily
      bordered: true
      enabled: !blocked
      opacity: blocked ? 0.55 : 1
      onClicked: header.refreshClicked(false)
      onRightClicked: if (!blocked) header.refreshClicked(true)
    }
  }
}
