<?xml version="1.0" encoding="UTF-8"?>
<xsl:stylesheet version="1.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform">

  <xsl:output method="html" encoding="UTF-8" omit-xml-declaration="yes" indent="no"/>

  <xsl:template match="/">
    <table class="data-table">
      <thead>
        <tr>
          <th>时间</th>
          <th>用户</th>
          <th>操作</th>
          <th>详情</th>
          <th>IP</th>
        </tr>
      </thead>
      <tbody>
        <xsl:for-each select="//log">
          <xsl:sort select="time" data-type="text" order="descending"/>
          <tr>
            <td><xsl:value-of select="time"/></td>
            <td><xsl:value-of select="user"/></td>
            <td><span class="status"><xsl:value-of select="action"/></span></td>
            <td><xsl:value-of select="detail"/></td>
            <td class="mono"><xsl:value-of select="ip"/></td>
          </tr>
        </xsl:for-each>
      </tbody>
    </table>
  </xsl:template>

</xsl:stylesheet>
