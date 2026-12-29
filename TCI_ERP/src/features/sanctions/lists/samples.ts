/** For the tests here and of the analytics service (parse.golden.test.ts). */

// Excerpts in the publishers' own formats (abridged, the shapes kept).
export const SDN = [
  '36,"AEROCARIBBEAN AIRLINES",-0- ,"CUBA",-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- ',
  '306,"BANCO NACIONAL DE CUBA",-0- ,"CUBA",-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,"a.k.a. \'BNC\'."',
  '7351,"PETROV, Ivan",individual,"RUSSIA-EO14024] [UKRAINE-EO13660",-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,"DOB 12 Jan 1961; nationality Russia; Gender Male."',
  '9001,"OCEAN STAR",vessel,"IRAN",-0- ,-0- ,"Crude Oil Tanker",-0- ,-0- ,-0- ,-0- ,-0- ',
].join('\n')
export const ALT = ['36,12,"aka","AERO-CARIBBEAN",-0- ', '7351,99,"aka","PETROV, Ivan Ivanovich",-0- '].join('\n')

export const UN = `<?xml version="1.0" encoding="UTF-8"?>
<CONSOLIDATED_LIST dateGenerated="2026-10-26T23:00:02.307Z">
  <INDIVIDUALS>
    <INDIVIDUAL>
      <DATAID>6907994</DATAID>
      <FIRST_NAME>FRANK KAKOLELE</FIRST_NAME>
      <SECOND_NAME>BWAMBALE</SECOND_NAME>
      <UN_LIST_TYPE>DRC</UN_LIST_TYPE>
      <REFERENCE_NUMBER>CDi.002</REFERENCE_NUMBER>
      <LISTED_ON>2005-11-01</LISTED_ON>
      <NATIONALITY><VALUE>Democratic Republic of the Congo</VALUE></NATIONALITY>
      <INDIVIDUAL_ALIAS><QUALITY>Good</QUALITY><ALIAS_NAME>FRANK KAKORERE</ALIAS_NAME></INDIVIDUAL_ALIAS>
      <INDIVIDUAL_ALIAS><QUALITY/><ALIAS_NAME/></INDIVIDUAL_ALIAS>
      <INDIVIDUAL_DATE_OF_BIRTH><TYPE_OF_DATE>EXACT</TYPE_OF_DATE><YEAR>1971</YEAR></INDIVIDUAL_DATE_OF_BIRTH>
    </INDIVIDUAL>
  </INDIVIDUALS>
  <ENTITIES>
    <ENTITY>
      <DATAID>6908402</DATAID>
      <FIRST_NAME>ADF &amp; Co</FIRST_NAME>
      <UN_LIST_TYPE>DRC</UN_LIST_TYPE>
      <REFERENCE_NUMBER>CDe.001</REFERENCE_NUMBER>
      <LISTED_ON>2014-06-30</LISTED_ON>
      <ENTITY_ALIAS><ALIAS_NAME>Allied Democratic Forces</ALIAS_NAME></ENTITY_ALIAS>
      <ENTITY_ADDRESS><COUNTRY>Uganda</COUNTRY></ENTITY_ADDRESS>
    </ENTITY>
  </ENTITIES>
</CONSOLIDATED_LIST>`

const EU_HEAD =
  'fileGenerationDate;Entity_LogicalId;Entity_EU_ReferenceNumber;Entity_SubjectType_ClassificationCode;Entity_Regulation_Programme;Entity_Regulation_PublicationDate;Entity_Remark;NameAlias_WholeName;Address_CountryDescription;BirthDate_BirthDate;BirthDate_Year;Citizenship_CountryDescription'
export const EU = [
  `\uFEFF${EU_HEAD}`,
  '23/10/2026;13;EU.27.28;person;IRQ;2003-07-08;(Saddam);Saddam Hussein Al-Tikriti;;1937-04-28;;IRAQ',
  '23/10/2026;13;EU.27.28;person;IRQ;2003-07-08;(Saddam);Abu Ali;;;;',
  '23/10/2026;20;EU.1.1;enterprise;RUS;2022-03-01;;"Bank ""Rossiya""";RUSSIAN FEDERATION;;;',
].join('\n')

export const UK = [
  'Report Date: 27-Oct-2026',
  'Last Updated,Unique ID,Name 6,Name 1,Name 2,Name 3,Name 4,Name 5,Name type,Name non-latin script,Regime Name,Designation Type,D.O.B,Nationality(/ies),Address Country,Date Designated,Other Information',
  '04/08/2026,RUS0001,SECHIN,Igor,Ivanovich,,,,Primary Name,Игорь Иванович СЕЧИН,The Russia Regulations,Individual,07/09/1960,Russia,,24/02/2022,CEO of Rosneft',
  '04/08/2026,RUS0001,SETCHIN,Igor,,,,,Alias,,The Russia Regulations,Individual,07/09/1960,Russia,,24/02/2022,CEO of Rosneft',
  '04/08/2026,RUS0002,ROSNEFT,,,,,,Primary Name,,The Russia Regulations,Entity,,,Russia,24/02/2022,',
].join('\n')
