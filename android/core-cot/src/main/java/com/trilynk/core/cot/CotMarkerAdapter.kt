package com.trilynk.core.cot

import com.trilynk.core.model.GeoPoint
import com.trilynk.core.model.Marker
import com.trilynk.core.model.MarkerType
import org.w3c.dom.Element
import java.io.StringReader
import java.io.StringWriter
import java.time.Instant
import javax.xml.XMLConstants
import javax.xml.parsers.DocumentBuilderFactory
import javax.xml.transform.OutputKeys
import javax.xml.transform.TransformerFactory
import javax.xml.transform.dom.DOMSource
import javax.xml.transform.stream.StreamResult
import org.xml.sax.InputSource

object CotMarkerAdapter {
    private const val MAX_XML_CHARS = 16_384
    private const val ACCESS_EXTERNAL_DTD = "http://javax.xml.XMLConstants/property/accessExternalDTD"
    private const val ACCESS_EXTERNAL_SCHEMA = "http://javax.xml.XMLConstants/property/accessExternalSchema"

    fun toCotEvent(marker: Marker): CotEvent = CotEvent(
        uid = marker.id,
        type = marker.type.cotType,
        time = marker.createdAt,
        start = marker.createdAt,
        stale = marker.expiresAt,
        point = marker.point,
        callsign = marker.name,
        remarks = marker.description,
    )

    fun fromCotEvent(event: CotEvent): Marker = Marker(
        id = event.uid,
        name = event.callsign.ifBlank { event.uid },
        type = MarkerType.entries.firstOrNull { it.cotType == event.type } ?: MarkerType.GENERIC,
        description = event.remarks,
        point = event.point,
        createdAt = event.start,
        expiresAt = event.stale,
    )

    fun toXml(marker: Marker): String {
        val event = toCotEvent(marker)
        val factory = DocumentBuilderFactory.newInstance()
        val document = factory.newDocumentBuilder().newDocument()
        val root = document.createElement("event")
        root.setAttribute("version", "2.0")
        root.setAttribute("uid", event.uid)
        root.setAttribute("type", event.type)
        root.setAttribute("how", "h-e")
        root.setAttribute("time", event.time.toString())
        root.setAttribute("start", event.start.toString())
        root.setAttribute("stale", event.stale.toString())
        document.appendChild(root)

        val point = document.createElement("point")
        point.setAttribute("lat", event.point.latitude.toString())
        point.setAttribute("lon", event.point.longitude.toString())
        point.setAttribute("hae", event.point.altitudeMeters.toString())
        point.setAttribute("ce", event.point.circularErrorMeters.toString())
        point.setAttribute("le", event.point.verticalErrorMeters.toString())
        root.appendChild(point)

        val detail = document.createElement("detail")
        val contact = document.createElement("contact")
        contact.setAttribute("callsign", event.callsign)
        val remarks = document.createElement("remarks")
        remarks.textContent = event.remarks
        detail.appendChild(contact)
        detail.appendChild(remarks)
        root.appendChild(detail)

        val transformer = TransformerFactory.newInstance().newTransformer()
        transformer.setOutputProperty(OutputKeys.OMIT_XML_DECLARATION, "yes")
        transformer.setOutputProperty(OutputKeys.INDENT, "no")
        val writer = StringWriter()
        transformer.transform(DOMSource(document), StreamResult(writer))
        return writer.toString()
    }

    fun fromXml(xml: String): Marker {
        require(xml.length <= MAX_XML_CHARS) { "CoT XML exceeds maximum size" }
        val documentBuilder = secureDocumentBuilderFactory().newDocumentBuilder()
        val document = documentBuilder.parse(InputSource(StringReader(xml)))
        val event = document.documentElement
        require(event.tagName == "event") { "CoT root element must be event" }
        val point = event.getElementsByTagName("point").item(0) as? Element
            ?: error("CoT point element missing")
        val detail = event.getElementsByTagName("detail").item(0) as? Element
        val contact = detail?.getElementsByTagName("contact")?.item(0) as? Element
        val remarks = detail?.getElementsByTagName("remarks")?.item(0)?.textContent.orEmpty()

        return fromCotEvent(
            CotEvent(
                uid = event.requiredAttribute("uid"),
                type = event.requiredAttribute("type"),
                time = Instant.parse(event.requiredAttribute("time")),
                start = Instant.parse(event.requiredAttribute("start")),
                stale = Instant.parse(event.requiredAttribute("stale")),
                point = GeoPoint(
                    latitude = point.requiredAttribute("lat").toDouble(),
                    longitude = point.requiredAttribute("lon").toDouble(),
                    altitudeMeters = point.optionalDouble("hae", 0.0),
                    circularErrorMeters = point.optionalDouble("ce", 9999999.0),
                    verticalErrorMeters = point.optionalDouble("le", 9999999.0),
                ),
                callsign = contact?.getAttribute("callsign").orEmpty(),
                remarks = remarks,
            ),
        )
    }

    private fun secureDocumentBuilderFactory(): DocumentBuilderFactory {
        return DocumentBuilderFactory.newInstance().apply {
            setFeature("http://apache.org/xml/features/disallow-doctype-decl", true)
            setFeature("http://xml.org/sax/features/external-general-entities", false)
            setFeature("http://xml.org/sax/features/external-parameter-entities", false)
            setAttribute(ACCESS_EXTERNAL_DTD, "")
            setAttribute(ACCESS_EXTERNAL_SCHEMA, "")
            isExpandEntityReferences = false
        }
    }

    private fun Element.requiredAttribute(name: String): String {
        val value = getAttribute(name)
        require(value.isNotBlank()) { "CoT attribute missing: $name" }
        return value
    }

    private fun Element.optionalDouble(name: String, default: Double): Double {
        val value = getAttribute(name)
        return if (value.isBlank()) default else value.toDouble()
    }
}
