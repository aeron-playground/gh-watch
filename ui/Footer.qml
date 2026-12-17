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

  spacing: Style.space(2)

  function budgetText() {
    if (!strings) return ""
    if (!budget) return strings.t("footer.noBudget")
    var text = strings.t("footer.budget").arg(Commons.I18n.formatNumber(budget.core.remaining))
      .arg(Commons.I18n.formatNumber(budget.core.limit))
    if (lastCost >= 0) text += " \u00b7 " + strings.t("footer.cost").arg(Commons.I18n.formatNumber(lastCost))
    return text
  }

  function waitText() {
    if (!strings || waitSeconds <= 0) return ""
    var key = paused ? "footer.paused" : "footer.next"
    return strings.t(key).arg(Commons.I18n.formatNumber(waitSeconds))
  }

  PlainText {
    width: footer.width
    text: footer.budgetText() + (footer.waitText() !== "" ? " \u00b7 " + footer.waitText() : "")
    color: footer.paused ? footer.warn : footer.dim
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
