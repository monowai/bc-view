import React from "react"
import SetDateOfBirthNotice from "./SetDateOfBirthNotice"

/** In place of a journey whose stages cannot be laid out without its owner's age. */
export default function StagesNeedBirthDate(): React.ReactElement {
  return (
    <SetDateOfBirthNotice>
      Your stages start from the age you are today.
    </SetDateOfBirthNotice>
  )
}
