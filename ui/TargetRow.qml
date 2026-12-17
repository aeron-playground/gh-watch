import QtQuick
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "../Model.js" as Model

// One grid row: target name, three counts with author tooltips, and the age of the newest item.
Item {
  id: row

  property var target: null
  property var summary: null
  property var targetState: null
  property real now: Date.now()
  property var strings: null
  property color foreground: Commons.Color.foreground
  property color dim: Commons.Color.muted
  property color fresh: Commons.Color.accent
  property string fontFamily: Style.font.family
  property var widths: [200, 84, 84, 84, 60]
  property bool expanded: false

  signal toggleExpanded()

  readonly property string status: targetState ? targetState.status : "ok"
  readonly property var columns: ["opened", "merged", "issues"]

  implicitHeight: Style.space(26)

  function nameText() {
    if (!target) return ""
    if (target.kind === "repo") return target.owner + "/" + target.repo
    return "@" + target.user
  }

  function subText() {
    if (!target || !strings) return ""
    if (target.kind === "user-in-repo") return strings.t("row.in").arg(target.repo)
    if (target.kind === "user") return strings.t("row.everywhere")
    return ""
  }

  function cell(column) {
    return summary ? summary[column] : null
  }

  function countText(c) {
    if (!c || c.missing) return "\u2013"
    return Commons.I18n.formatNumber(c.count) + (c.lowerBound ? "+" : "")
  }

  function newText(c) {
    if (!c || c.missing || c.newCount <= 0) return ""
    return "+" + Commons.I18n.formatNumber(c.newCount) + (c.newLowerBound ? "+" : "")
  }

  function authorsText(c) {
    if (!c || !c.authors || c.authors.length === 0) return ""
    var parts = []
    for (var i = 0; i < c.authors.length && i < 8; i++) parts.push("@" + c.authors[i].login + " \u00d7" + c.authors[i].count)
    var text = parts.join(" \u00b7 ")
    if (c.authors.length > 8) text += " " + strings.t("row.moreAuthors").arg(c.authors.length - 8)
    return text
  }

  function ageText(ms) {
    if (!ms) return "\u2013"
    var p = Model.ageParts(ms, now)
    return p.unit === "now" ? strings.t("age.now") : strings.t("age." + p.unit).arg(p.n)
  }

  function statusText() {
    if (!strings || !targetState) return ""
    if (status === "moved") return strings.t("row.moved").arg(targetState.movedTo)
    if (status === "notFound") return strings.t("row.notFound")
    if (status === "stopped") return strings.t("row.stopped")
    if (status === "error") return strings.t("row.error").arg(targetState.error)
    return ""
  }

  Rectangle {
    anchors.fill: parent
    color: rowMouse.containsMouse ? Style.hoverFillFor(row.foreground, Commons.Color.accent) : "transparent"
    radius: Style.space(4)
  }

  MouseArea {
    id: rowMouse
    anchors.fill: parent
    hoverEnabled: true
    cursorShape: Qt.PointingHandCursor
    onClicked: row.toggleExpanded()
  }

  Row {
    anchors.fill: parent
    anchors.leftMargin: Style.space(6)

    Item {
      width: row.widths[0]
      height: parent.height

      Row {
        anchors.verticalCenter: parent.verticalCenter
        spacing: Style.space(6)

        PlainText {
          text: row.expanded ? "\u25be" : "\u25b8"
          color: row.dim
          font.family: row.fontFamily
          font.pixelSize: Style.font.body
        }

        PlainText {
          id: name
          text: row.nameText()
          color: row.target && row.target.kind === "repo" ? row.foreground : Commons.Color.accent
          font.family: row.fontFamily
          font.pixelSize: Style.font.body
          font.underline: nameMouse.containsMouse
          elide: Text.ElideRight
          width: Math.min(implicitWidth, row.widths[0] - Style.space(70))

          MouseArea {
            id: nameMouse
            anchors.fill: parent
            hoverEnabled: true
            cursorShape: Qt.PointingHandCursor
            onClicked: Qt.openUrlExternally(Model.targetUrl(row.target))
          }
        }

        PlainText {
          text: row.subText()
          color: row.dim
          font.family: row.fontFamily
          font.pixelSize: Style.font.bodySmall
          visible: text !== ""
        }
      }
    }

    // A row in trouble shows why instead of numbers that would be wrong.
    PlainText {
      visible: row.status !== "ok"
      width: row.widths[1] + row.widths[2] + row.widths[3] + row.widths[4]
      anchors.verticalCenter: parent.verticalCenter
      horizontalAlignment: Text.AlignRight
      text: row.statusText()
      color: row.dim
      font.family: row.fontFamily
      font.pixelSize: Style.font.bodySmall
      elide: Text.ElideRight
    }

    Repeater {
      model: row.status === "ok" ? row.columns : []

      Item {
        id: numberCell
        required property string modelData
        readonly property var c: row.cell(modelData)
        width: row.widths[1]
        height: parent.height

        Row {
          anchors.right: parent.right
          anchors.rightMargin: Style.space(8)
          anchors.verticalCenter: parent.verticalCenter
          spacing: Style.space(4)

          PlainText {
            text: row.countText(numberCell.c)
            color: numberCell.c && numberCell.c.count > 0 ? row.foreground : row.dim
            font.family: row.fontFamily
            font.pixelSize: Style.font.body
          }

          PlainText {
            text: row.newText(numberCell.c)
            visible: text !== ""
            color: row.fresh
            font.family: row.fontFamily
            font.pixelSize: Style.font.bodySmall
            font.bold: true
          }
        }

        MouseArea {
          id: cellMouse
          anchors.fill: parent
          hoverEnabled: true
          acceptedButtons: Qt.NoButton
        }

        PanelToolTip {
          visible: cellMouse.containsMouse && text !== ""
          text: row.authorsText(numberCell.c)
          fontFamily: row.fontFamily
        }
      }
    }

    PlainText {
      visible: row.status === "ok"
      width: row.widths[4]
      anchors.verticalCenter: parent.verticalCenter
      horizontalAlignment: Text.AlignRight
      text: row.ageText(row.summary ? row.summary.lastMs : 0)
      color: row.dim
      font.family: row.fontFamily
      font.pixelSize: Style.font.bodySmall
    }
  }
}
