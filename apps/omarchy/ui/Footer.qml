import QtQuick
import qs.Commons
import qs.Commons as Commons

// Request budget, cost of the last refresh, and when the next one is allowed.
Column {
  id: footer

  property var strings: null
  property color dim: Commons.Color.muted
  property color warn: Commons.Color.urgent
  property string fontFamily: Style.font.family
  property var budget: null
  property int lastCost: -1
  property string authMode: "unknown"
  property int waitSeconds: 0
  property bool paused: false
  property bool authRejected: false
  readonly property var partList: parts()

  spacing: Style.space(2)

  // Each part is one whole translated sentence. The Flow lays them out and wraps them.
  function parts() {
    if (!strings) return []
    var out = []
    if (!budget) out.push({ text: strings.t("footer.noBudget"), warn: false })
    else out.push({ text: strings.t("footer.budget").arg(Commons.I18n.formatNumber(budget.core.remaining))
      .arg(Commons.I18n.formatNumber(budget.core.limit)), warn: false })
    if (lastCost >= 0) out.push({ text: strings.t("footer.cost").arg(Commons.I18n.formatNumber(lastCost)), warn: false })
    if (waitSeconds > 0) out.push({ text: strings.t(paused ? "footer.paused" : "footer.next")
      .arg(Commons.I18n.formatNumber(waitSeconds)), warn: paused })
    return out
  }

  Flow {
    width: footer.width
    spacing: Style.space(10)

    Repeater {
      model: footer.partList

      Row {
        required property var modelData
        required property int index
        spacing: Style.space(10)

        PlainText {
          text: modelData.text
          color: modelData.warn ? footer.warn : footer.dim
          font.family: footer.fontFamily
          font.pixelSize: Style.font.bodySmall
        }

        // A trailing dot keeps a wrapped line from starting with one.
        PlainText {
          visible: index < footer.partList.length - 1
          text: "\u00b7"
          color: footer.dim
          font.family: footer.fontFamily
          font.pixelSize: Style.font.bodySmall
        }
      }
    }
  }

  PlainText {
    width: footer.width
    visible: footer.authRejected
    text: footer.strings ? footer.strings.t("footer.authRejected") : ""
    color: footer.warn
    font.family: footer.fontFamily
    font.pixelSize: Style.font.bodySmall
    wrapMode: Text.WordWrap
  }

  PlainText {
    width: footer.width
    visible: footer.authMode === "none"
    text: footer.strings ? footer.strings.t("footer.noLogin") : ""
    color: footer.warn
    font.family: footer.fontFamily
    font.pixelSize: Style.font.bodySmall
    wrapMode: Text.WordWrap
  }
}
