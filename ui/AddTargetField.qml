import QtQuick
import qs.Commons
import qs.Commons as Commons
import qs.Ui

// Text field that adds a target on Enter and shows why when it can't.
Column {
  id: add

  property var strings: null
  property color foreground: Commons.Color.foreground
  property color warn: Commons.Color.urgent
  property string fontFamily: Style.font.family
  property string error: ""

  // The panel validates and saves the text, then calls showError("") or showError(code).
  signal submitted(string text)

  spacing: Style.space(4)

  function showError(code) {
    error = code
    if (code === "") field.text = ""
  }

  TextField {
    id: field
    width: add.width
    foreground: add.foreground
    font.family: add.fontFamily
    font.pixelSize: Style.font.body
    placeholderText: add.strings ? add.strings.t("add.placeholder") : ""
    onTextChanged: add.error = ""
    onAccepted: add.submitted(text)
  }

  PlainText {
    width: add.width
    visible: add.error !== ""
    text: add.strings && add.error !== "" ? add.strings.t("add.error." + add.error) : ""
    color: add.warn
    font.family: add.fontFamily
    font.pixelSize: Style.font.bodySmall
    wrapMode: Text.WordWrap
  }
}
