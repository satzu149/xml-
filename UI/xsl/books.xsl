<?xml version="1.0" encoding="UTF-8"?>
<xsl:stylesheet version="1.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform">

  <xsl:output method="html" encoding="UTF-8" omit-xml-declaration="yes" indent="no"/>

  <xsl:template match="/">
    <table class="book-table">
      <thead>
        <tr>
          <th>编号</th>
          <th>书名</th>
          <th>作者</th>
          <th>分类</th>
          <th>价格（元）</th>
          <th>成色</th>
          <th>卖家</th>
          <th>发布时间</th>
          <th>状态</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>
        <!-- 用 //book 而不是 books/book：根元素叫 catalog 或 books 都能匹配 -->
        <xsl:for-each select="//book">
          <xsl:sort select="__SORT_SELECT__" data-type="__SORT_TYPE__" order="__SORT_ORDER__"/>

          <!-- 编号：属性 id 优先，其次子元素 bookId -->
          <xsl:variable name="bookId">
            <xsl:choose>
              <xsl:when test="@id"><xsl:value-of select="@id"/></xsl:when>
              <xsl:when test="bookId"><xsl:value-of select="bookId"/></xsl:when>
            </xsl:choose>
          </xsl:variable>

          <!-- 卖家：sellerName（昵称）优先，其次 seller 子元素，最后 @seller 属性 -->
          <xsl:variable name="seller">
            <xsl:choose>
              <xsl:when test="sellerName"><xsl:value-of select="sellerName"/></xsl:when>
              <xsl:when test="seller"><xsl:value-of select="seller"/></xsl:when>
              <xsl:when test="@seller"><xsl:value-of select="@seller"/></xsl:when>
            </xsl:choose>
          </xsl:variable>

          <!-- 状态：子元素 status 优先，其次属性 -->
          <xsl:variable name="status">
            <xsl:choose>
              <xsl:when test="status"><xsl:value-of select="status"/></xsl:when>
              <xsl:when test="@status"><xsl:value-of select="@status"/></xsl:when>
              <xsl:otherwise>在售</xsl:otherwise>
            </xsl:choose>
          </xsl:variable>

          <tr>
            <td class="mono"><xsl:value-of select="$bookId"/></td>
            <td><xsl:value-of select="title"/></td>
            <td><xsl:value-of select="author"/></td>
            <td><xsl:value-of select="category"/></td>
            <td class="price"><xsl:value-of select="format-number(number(price), '0.00')"/></td>
            <td><xsl:value-of select="condition"/></td>
            <td><xsl:value-of select="$seller"/></td>
            <td><xsl:value-of select="publishDate"/></td>
            <td><span class="status"><xsl:value-of select="$status"/></span></td>
            <td class="ops">
              <button type="button" class="link" data-act="view"><xsl:attribute name="data-id"><xsl:value-of select="$bookId"/></xsl:attribute>查看</button>
              <button type="button" class="link" data-act="keep"><xsl:attribute name="data-id"><xsl:value-of select="$bookId"/></xsl:attribute>收藏</button>
            </td>
          </tr>
        </xsl:for-each>
      </tbody>
    </table>
  </xsl:template>

</xsl:stylesheet>
