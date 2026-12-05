/**
 * Starter text for the first ODIPA article, loaded from the "Start from the
 * voter privacy article" button in the Articles admin. It is only a starting
 * point for the editor. Nothing is published until an admin saves it, adds the
 * author, checks every claim against the sources, and clicks Publish.
 */
export const STARTER_ARTICLE = {
  title: 'Your Vote Is Private. Is Your Voter Data?',
  summary:
    'Your ballot is secret, but your voter registration details can legally reach political campaigns. Here is what they can see, what you cannot opt out of, and three ways to limit the rest.',
  author: 'Nicholas',
  sources: [
    'California Secretary of State, Voter Registration Information File Request | https://www.sos.ca.gov/elections/voter-registration/voter-registration-information-file-request',
    'California Secretary of State, Access to Voter Registration Information (regulations) | https://www.sos.ca.gov/administration/regulations/current-regulations/elections/access-voter-registration-information',
  ].join('\n'),
  body: `As each United States election approaches, millions of California residents make their plans to cast their ballots, whether in person or by mail. During this period you may also notice more political phone calls, text messages, emails, or campaign mail. This is no coincidence. Political campaigns commonly rely on voter information to identify potential supporters, communicate with voters, and encourage participation in an upcoming election.

Much of that outreach is informed by personal information that campaigns can legally obtain from voter registration records. When Californians register to vote, certain details they provide may become accessible to political organizations, allowing campaigns to better understand and target prospective voters. These records do not reveal how an individual voted, but they can give campaigns a lot of information about the people they are trying to reach.

This raises two questions: What information can political campaigns access about you, and how can you prevent your voter information from being shared?

## What do political campaigns know about you?

In California, when a resident registers to vote, they provide personal information such as their name, residential address, date of birth, and political party preference. This information is compiled into a voter registration record. These records are not generally available to the public. However, California law allows certain organizations and individuals, including political campaigns, to request access to this information for authorized purposes.

Campaigns may also request a voter's participation history. This identifies which previous elections a voter took part in and whether they voted by mail or in person. It is kept separately from the voter registration record and does not disclose which candidates or ballot measures a person voted for.

## Can you prevent your voter information from being shared?

California gives residents an opt-out for certain commercial uses of their personal information under the California Consumer Privacy Act (CCPA). No such option exists for registered voters to stop their information from being shared for legally authorized political purposes.

There are limited exceptions. California's Safe at Home program, for example, lets people who meet certain eligibility requirements, including survivors of domestic violence and stalking, register to vote confidentially. That protection is meant for people facing particular safety concerns. It does not cover voters who simply want more data privacy. As a result, most California registered voters have little control over whether their registration information is made available to authorized political organizations.

That does not mean voters have no control at all. Campaigns also collect information through political surveys, online petitions, donation forms, and other forms a prospective voter fills in. This extra information gives campaigns a more tailored picture of a voter's interests and preferences, and it is the part you decide to share or not share. Being mindful of what you volunteer helps limit unnecessary data collection.

## How can you protect your data privacy this election?

Although California voters cannot generally opt out of their authorized voter registration data being shared, there are steps you can take to limit the collection of additional personal information.

1. Use official election resources. When you check your voter registration status or look for election information, use official government websites, or websites with URLs ending in .gov. California's Secretary of State provides a My Voter Status portal where voters can review their registration information. If you miss the regular registration deadline, which traditionally falls 15 days before Election Day, you may still be able to conditionally register and vote through Election Day at your county elections office or an authorized in-person voting location.
2. Be mindful of what information you share. Before answering a political survey, signing an online petition, or subscribing to campaign messages, think about what is being asked and whether it is necessary. Sharing extra contact details such as a personal email address, phone number, or political candidate preference gives organizations more than they may already have from voter registration records.
3. Be cautious of unsolicited political communications. As Election Day approaches, voters may receive more political emails, calls, and texts. Many are legitimate. Avoid clicking unfamiliar links or giving sensitive information in response to unsolicited messages, especially ones that claim you must act immediately to keep your voter eligibility.

## Your vote matters. So does your privacy.

California law protects the secrecy of what is in your ballot. That protection does not extend to every piece of information tied to your voter registration or political activity. Voters have limited control over what the law allows to be disclosed, but knowing what campaigns can access matters. It is just as important to be selective about the extra details you share with campaigns through surveys, petitions, and forms.

For more on voter registration and voter privacy protections, see the California Secretary of State's [Elections and Voter Information](https://www.sos.ca.gov/elections) pages.`,
}


/**
 * Starter text for the ID check article, loaded from the "Start from the ID
 * check article" button in the Articles admin. Built from a fact-check of the
 * claims, with sources below. Nothing is published until an admin saves it,
 * confirms the author, checks every claim against the sources, and clicks Publish.
 */
export const ID_CHECK_ARTICLE = {
  title: 'What happens to your ID after a website checks it',
  summary:
    'More apps and websites ask for a photo of your ID. Here is who sees it, why a copy is often kept, what the IDScan breach showed, and the steps that protect you.',
  author: 'Jasper Vale',
  sources: [
    'TechCrunch, IDScan confirms data breach (Sept 10, 2026) | https://techcrunch.com/2026/09/10/id-verification-giant-idscan-confirms-data-breach-with-more-than-150-million-drivers-licenses-stolen/',
    'eSecurity Planet, IDScan breach filing shows 13 million people affected | https://www.esecurityplanet.com/news/news-idscan-data-breach-13-million-people/',
    'The Record, lawmakers\' letter on the IDScan breach (Nov 24, 2026) | https://therecord.media/idscan-data-breach-warning-congressional-letter',
    'GadgetReview, IDScan offers free ID protection (Sept 11, 2026) | https://www.gadgetreview.com/idscan-leaked-drivers-licenses-now-its-offering-free-id-protection',
    'FTC, Data Breaches, What to Know, What to Do | https://www.bulkorder.ftc.gov/system/files/publications/pdf-0217-idt_data-breaches-what_to_know_what_to_do.pdf',
    'FTC, Credit Freezes and Fraud Alerts | https://consumer.ftc.gov/articles/credit-freezes-and-fraud-alerts',
    'Experian, What Should I Do if My Driver\'s License Number Is Stolen? | https://www.experian.com/blogs/ask-experian/what-should-i-do-if-my-drivers-license-number-is-stolen',
  ].join('\n'),
  body: `More apps and websites now ask you to upload a photo of your driver's license or passport, and sometimes a selfie, to prove who you are or how old you are. It takes a few seconds. What happens to that photo afterward is the part most people never see.

## Who actually looks at your ID

Often the business you're dealing with doesn't check your ID itself. It sends the scan to an outside identity check company. That company reads the ID, may compare it with your selfie, and tells the business whether you passed. Your ID now sits with a company you may never have heard of.

## Your scan may not be deleted

Checking an ID takes a moment, but keeping a copy is often the default. Security reporter Brian Krebs found more than two dozen identity check companies that store scanned IDs, often by default, and some charge businesses extra to stop keeping them (The Record, November 2026). A copy of your license can stay on a company's servers long after you've forgotten the sign-up.

## What happened at IDScan

In September 2026, IDScan, a Louisiana company that checks IDs for businesses such as entertainment venues and cannabis dispensaries, said an outsider may have accessed and copied customer information stored in its cloud. The company said this may include full names, driver's license numbers and other government ID numbers. Canada's privacy commissioner, which opened its own investigation, described the stolen data as including scans of licenses and other IDs.

The full size is still unclear. A seller on the dark web advertised license data on more than 150 million people in the US and Canada, and news reports put it at about 153 million records. A breach listing filed in Texas puts the number of people affected at 13 million. The FBI is investigating. In November 2026, six members of Congress from both parties wrote to identity check companies about how they store ID data, and said about 600,000 medical cards and work permits were also exposed.

## Why a stolen ID scan matters

You can change a password. You can't easily change your face, birth date or home address. A stolen license number and photo can be used to try to open accounts in your name, make fake IDs, or be mixed with other real details to build a made-up identity.

## Before you upload your ID

- Ask whether there's another way to verify, such as showing your ID in person.
- Check the privacy policy, or ask the business, which company checks the ID, whether a copy is kept and for how long.
- Only upload through the company's own website or app, not from a link in a message you weren't expecting.
- Don't email or text a photo of your ID unless you know exactly who receives it.

## If you think your ID was exposed

1. Read any notice you get. IDScan says it is contacting people who may be affected and offering free credit monitoring and identity protection. The FTC says that when a company offers free credit monitoring after a breach, you should take it.
2. Freeze your credit at Equifax, Experian and TransUnion. The FTC says a freeze is free to place and lift and doesn't affect your credit score.
3. If you'd rather not freeze, place a fraud alert. It lasts one year, and you only need to contact one of the three credit bureaus.
4. Check your credit reports for free at AnnualCreditReport.com and look for accounts you don't recognize.
5. Ask your state's DMV whether you can be given a new license number.
6. If someone uses your information, report it at IdentityTheft.gov and contact your bank and card companies.

## Free ODIPA tools that can help

ODIPA builds free, open-source privacy tools. Two of them fit this problem. Both run on your own computer from the command line, so they suit readers who are comfortable with that.

- [Privacy Policy Scanner](https://github.com/odipa/policy-scanner) reads a company's privacy policy and flags warning signs, including keeping data with no end date and collecting biometric data such as face scans. Run it on a site's policy before you upload your ID. It looks for keywords and is not a legal review.
- [GDPR / CCPA Request Generator](https://github.com/odipa/gdpr-request-gen) writes a formal letter asking a company what personal data it holds about you, or asking it to delete that data, such as a stored copy of your ID. In the US it covers California's law, so whether you can ask for deletion depends on where you live. The letters are a starting point and have not been reviewed by a lawyer.

## The bottom line

A quick ID check can leave a copy of your ID with a company you never chose. Share it only when you have to, ask what happens to it, and freeze your credit if it may have leaked.`,
}
